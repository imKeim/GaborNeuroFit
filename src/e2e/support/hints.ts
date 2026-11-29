import type { Page } from '@playwright/test';

/**
 * Starts watching the status bar for the next hint and resolves with its text.
 *
 * Call it *before* the action that triggers the hint and await it after. On a cold
 * Vite server the `click()` call itself can take longer than the 1.2 s gameplay
 * budget (`GAMEPLAY_HINT_MS` in `src/app/session/hints.ts`), so an assertion issued
 * after `click()` returns misses a hint that was shown and retired inside the slow
 * click. The polling starts in the page as soon as this function is called, samples
 * every 100 ms and only resolves while the bar is in `hint-mode` with non-empty
 * text, so it proves the hint appeared instead of racing its window.
 */
export async function observeHint(page: Page): Promise<string> {
    const handle = await page.waitForFunction(
        () => {
            const bar = document.getElementById('mode-status-bar');
            if (!bar || !bar.classList.contains('hint-mode')) return null;
            const text = (document.getElementById('status-hint')?.textContent ?? '').trim();
            return text === '' ? null : text;
        },
        undefined,
        { polling: 100, timeout: 8_000 },
    );
    return String(await handle.jsonValue());
}
