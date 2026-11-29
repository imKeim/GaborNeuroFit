import { test, expect, type Page } from '@playwright/test';

/**
 * Structure guard of the settings sheet.
 *
 * `12-calibration.css` reaches into the sheet by position:
 * `.modal-scroll-body > *`, `.modal-scroll-body > #accordion-content-4` and
 * `#anaglyph-settings-panel > .settings-row:nth-child(1|2|4)`. The section
 * components render as fragments (no wrapper), so the direct children of the
 * scroll body and of the calibration panel are a contract: a wrapper, a reordered
 * row or a dropped `data-visible-in` changes what the calibration state hides
 * without changing any class or id the DOM diff would notice.
 */
const openSheet = async (page: Page) => {
    await page.click('#btn-settings');
    // The portal hands focus to the dialog and, one fade-in tick later (~50 ms),
    // to the active tab; wait for the hand-off before reading the live tree.
    await expect(page.locator('#settings-tab-gabor')).toBeFocused();
};

const childLabels = (page: Page, selector: string) =>
    page.evaluate((parentSelector) => {
        const parent = document.querySelector(parentSelector);
        if (!parent) throw new Error(`missing ${parentSelector}`);
        const label = (element: Element) => {
            const tag = element.tagName.toLowerCase();
            const base = element.id ? `${tag}#${element.id}` : `${tag}.${[...element.classList].join('.')}`;
            const visibleIn = element.getAttribute('data-visible-in');
            return visibleIn === null ? base : `${base}[data-visible-in=${visibleIn}]`;
        };
        return [...parent.children].map(label);
    }, selector);

test.describe('settings sheet structure', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('keeps the 15 scroll-body roots and the seven calibration panel children in order', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        // Global group; six Gabor roots; three Synoptophore roots; three RDS roots;
        // the hardware header and its content, which carry no `data-visible-in`.
        expect(await childLabels(page, '#settings-modal .modal-scroll-body')).toEqual([
            'div.settings-group',
            'div#row-preset-mode[data-visible-in=gabor]',
            'div.settings-group.settings-group--dashed[data-visible-in=gabor]',
            'div#accordion-header-2[data-visible-in=gabor]',
            'div#accordion-content-2[data-visible-in=gabor]',
            'div#accordion-header-3[data-visible-in=gabor]',
            'div#accordion-content-3[data-visible-in=gabor]',
            'div.settings-group.settings-group--dashed[data-visible-in=synoptophore]',
            'div#accordion-header-5[data-visible-in=synoptophore]',
            'div#accordion-content-5[data-visible-in=synoptophore]',
            'div.settings-group.settings-group--dashed[data-visible-in=rds]',
            'div#accordion-header-6[data-visible-in=rds]',
            'div#accordion-content-6[data-visible-in=rds]',
            'div#accordion-header-4',
            'div#accordion-content-4',
        ]);

        // Six `.settings-row` plus the fusion-test button, which `order: -1` pins on top.
        expect(await childLabels(page, '#anaglyph-settings-panel')).toEqual([
            'div.settings-row',
            'div.settings-row',
            'div#row-strong-attenuation[data-visible-in=gabor,synoptophore]',
            'div#row-fusion-lock[data-visible-in=gabor]',
            'div.settings-row',
            'div.settings-row',
            'button#btn-fusion-test',
        ]);
    });
});
