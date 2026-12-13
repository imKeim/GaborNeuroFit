import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance: the foveal cross is faded out, never blinked away.
 *
 * The cross has two independent hide paths — `[data-cross-state="hidden"]` (module 07)
 * and the global pause override `#container.paused-state` (module 05) — and both must
 * ride the same 150 ms opacity fade. The visibility flip is delayed by that fade while
 * the cross disappears and delayed by nothing while it returns, so the committed
 * computed end state (`opacity: 0`, `visibility: hidden`) is untouched.
 *
 * The assertions read a real rAF sampler of the computed style instead of only the end
 * state: a `visibility: hidden` that lands before the first mid-fade frame is exactly
 * the hard blink this test exists to catch.
 */

/** One frame of the cross, captured through `getComputedStyle`. */
type CrossSample = {
    /** Milliseconds since the sampler was installed. */
    ms: number;
    opacity: number;
    visibility: string;
};

/** Long enough to hold the 150 ms fade plus the frame that reports it finished. */
const SAMPLE_WINDOW_MS = 700;

/** Runs on Chromium only, like the neighbouring specs: it samples compositor output. */
test.describe('foveal cross fades on every hide path', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'compositor transition sampling runs on Chromium');

    const container = (page: Page) => page.locator('#container');

    /** A sample that is painted but neither fully on nor fully off: mid-fade. */
    const isFading = (sample: CrossSample): boolean => sample.opacity > 0.01 && sample.opacity < 0.99;

    /**
     * The first hidden frame after `from`. The sampler can open on the boot state, which
     * is already hidden, so the fade's own flip must not be confused with that sample.
     */
    const firstHiddenAfter = (rows: CrossSample[], from: number): number =>
        rows.findIndex((row, index) => index > from && row.visibility === 'hidden');

    /**
     * Records `[elapsedMs, opacity, visibility]` of `#cross` every frame for
     * `SAMPLE_WINDOW_MS`. Installed before the trigger, so the whole hide is captured.
     */
    const sampleCross = (page: Page): Promise<void> =>
        page.evaluate((windowMs) => {
            const cross = document.getElementById('cross');
            if (!cross) throw new Error('#cross is missing');
            const samples: { ms: number; opacity: number; visibility: string }[] = [];
            (window as { __crossSamples?: typeof samples }).__crossSamples = samples;
            const installedAt = performance.now();
            const record = (now: number): void => {
                const style = getComputedStyle(cross);
                samples.push({
                    ms: Math.round(now - installedAt),
                    opacity: Number(style.opacity),
                    visibility: style.visibility,
                });
                if (now - installedAt < windowMs) requestAnimationFrame(record);
            };
            requestAnimationFrame(record);
        }, SAMPLE_WINDOW_MS);

    const crossSamples = (page: Page): Promise<CrossSample[]> =>
        page.evaluate(() => (window as { __crossSamples?: CrossSample[] }).__crossSamples ?? []);

    /** Waits until the fade is down: mid-fade frames first, the hidden frame after them. */
    const waitForFadeDown = async (page: Page): Promise<CrossSample[]> => {
        await expect
            .poll(
                async () => {
                    const rows = await crossSamples(page);
                    const firstFade = rows.findIndex(isFading);
                    return firstFade >= 0 && firstHiddenAfter(rows, firstFade) > firstFade;
                },
                { timeout: 3000 }
            )
            .toBe(true);
        return crossSamples(page);
    };

    /** Waits until the fade is up: a painted frame that is already visible again. */
    const waitForFadeUp = async (page: Page): Promise<CrossSample[]> => {
        await expect
            .poll(
                async () => {
                    const rows = await crossSamples(page);
                    return rows.some((row) => row.opacity > 0.05 && row.opacity < 0.95 && row.visibility === 'visible');
                },
                { timeout: 3000 }
            )
            .toBe(true);
        return crossSamples(page);
    };

    /**
     * Proves the sampled hide is a transition, not an instant state swap: the cross is
     * still visible while it is semi-transparent, and the hidden frame waits for the
     * fade instead of cutting it.
     */
    const expectCrossFadedDown = (rows: CrossSample[]): void => {
        const fading = rows.filter(isFading);
        expect(fading.length).toBeGreaterThan(0);
        expect(fading.every((row) => row.visibility === 'visible')).toBe(true);

        const firstFade = rows.findIndex(isFading);
        const flip = firstHiddenAfter(rows, firstFade);
        expect(flip).toBeGreaterThan(firstFade);
        // 150 ms of opacity: the flip cannot trail the first mid-fade frame by less.
        expect(rows[flip].ms - rows[firstFade].ms).toBeGreaterThan(100);
        // The committed end state: fully hidden and fully transparent together.
        expect(rows[flip].opacity).toBeLessThanOrEqual(0.01);
    };

    /** The per-property transition lists of `#cross`, as the compositor sees them. */
    const readTransition = (page: Page): Promise<{
        properties: string[];
        durations: string[];
        delays: string[];
        opacity: number;
        visibility: string;
        visibilityDelay: string;
    }> =>
        page.evaluate(() => {
            const cross = document.getElementById('cross');
            if (!cross) throw new Error('#cross is missing');
            const style = getComputedStyle(cross);
            const split = (value: string): string[] => value.split(',').map((part) => part.trim());
            return {
                properties: split(style.transitionProperty),
                durations: split(style.transitionDuration),
                delays: split(style.transitionDelay),
                opacity: Number(style.opacity),
                visibility: style.visibility,
                visibilityDelay: style.getPropertyValue('--cross-visibility-delay').trim(),
            };
        });

    /** The delay the transition list applies to `property`, asserted to be listed. */
    const delayOf = (
        transition: Awaited<ReturnType<typeof readTransition>>,
        property: string
    ): string => {
        const index = transition.properties.indexOf(property);
        expect(index).toBeGreaterThanOrEqual(0);
        return transition.delays[index] ?? '';
    };

    test('the curtain hides the cross through a real 150 ms fade', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/');
        await expect(container(page)).toHaveAttribute('data-cross-state', 'hidden');

        // The boot state is the same hidden state the fade must end in: nothing changed.
        const boot = await readTransition(page);
        expect(boot.durations[boot.properties.indexOf('opacity')]).toBe('0.15s');
        expect(delayOf(boot, 'visibility')).toBe('0.15s');
        expect(boot.visibilityDelay).toBe('0.15s');
        expect(boot.visibility).toBe('hidden');
        expect(boot.opacity).toBe(0);

        await sampleCross(page);
        await page.locator('#btn-start').click({ force: true });

        expectCrossFadedDown(await waitForFadeDown(page));
        expect(errors).toEqual([]);
    });

    test('the pause override hides the cross through the same fade', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/');
        await page.locator('#btn-start').click({ force: true });
        // Pause is legal only once the flash is over; locale-independent signal.
        await expect(page.locator('#btn-pause')).toBeEnabled({ timeout: 5000 });
        // The stimulus is on screen and the cross with it.
        await expect.poll(async () => (await readTransition(page)).opacity, { timeout: 5000 }).toBe(1);

        await sampleCross(page);
        await page.keyboard.press('p');
        await expect(container(page)).toHaveAttribute('data-paused', 'true');

        expectCrossFadedDown(await waitForFadeDown(page));

        // This is the path module 07 alone cannot fix: the delayed flip lives here too.
        const paused = await readTransition(page);
        expect(paused.visibility).toBe('hidden');
        expect(paused.opacity).toBe(0);
        expect(delayOf(paused, 'visibility')).toBe('0.15s');
        expect(paused.visibilityDelay).toBe('0.15s');

        // The end state survives the pause: still hidden, still fully transparent.
        await page.waitForTimeout(250);
        const settled = await readTransition(page);
        expect(settled.opacity).toBe(0);
        expect(settled.visibility).toBe('hidden');

        // Resuming brings the cross back at once: the visibility delay is zero when shown.
        await sampleCross(page);
        await page.keyboard.press('p');
        const shownRows = await waitForFadeUp(page);
        // No lag: the cross is already visible while it is still semi-transparent.
        expect(shownRows.some((row) => row.opacity < 0.5 && row.visibility === 'visible')).toBe(true);

        await expect.poll(async () => (await readTransition(page)).opacity, { timeout: 2000 }).toBe(1);
        const shown = await readTransition(page);
        expect(shown.visibility).toBe('visible');
        expect(delayOf(shown, 'visibility')).toBe('0s');
        expect(shown.visibilityDelay).toBe('0s');
        expect(errors).toEqual([]);
    });
});
