/**
 * @file progress-chart.ts
 * @description Procedural SVG progress charts of the legacy dashboard. Ported
 * from `main:src/ui/screen.ts` (renderProgressChart / renderRdsProgressChart /
 * renderSynopProgressChart) so the markup matches the reference node for node.
 *
 * The geometric constants, colours and label formats are the reference values;
 * only the session objects were replaced by plain `{ value }` points, so the
 * renderer stays a presentation concern and the component supplies the field
 * of its modality.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** @description Physiological constant: 16 px shift is 1 prism diopter at 50-70 cm. */
const PIXELS_PER_PRISM_DIOPTER = 16.0;

const WIDTH = 320;
const HEIGHT = 120;
const LEFT_MARGIN = 32;
const RIGHT_MARGIN = 15;
const TOP_MARGIN = 15;
const BOTTOM_MARGIN = 15;

const PLOT_WIDTH = WIDTH - LEFT_MARGIN - RIGHT_MARGIN;
const PLOT_HEIGHT = HEIGHT - TOP_MARGIN - BOTTOM_MARGIN;

/** @description Centred placeholder of the reference build for < 2 samples. */
function emptyMarkup(emptyText: string): string {
    return `<span style="font-size: 11px; color: var(--color-ink-muted); text-align: center; padding: 0 10px; font-weight: 300; line-height: 1.45;">${emptyText}</span>`;
}

/** @description Shared skeleton: grid lines, labels, polyline and point circles. */
function chartMarkup(
    gradientId: string,
    gradientEnd: string,
    topLabel: string,
    bottomLabel: string,
    points: string[],
    circles: string[]
): string {
    return `
        <svg width="100%" height="100%" viewBox="0 0 ${WIDTH} ${HEIGHT}" style="overflow: visible; display: block;">
            <defs>
                <linearGradient id="${gradientId}" x1="${LEFT_MARGIN}" y1="0" x2="${WIDTH - RIGHT_MARGIN}" y2="0" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#3b90ff" />
                    <stop offset="100%" stop-color="${gradientEnd}" />
                </linearGradient>
            </defs>
            <line x1="${LEFT_MARGIN}" y1="${TOP_MARGIN}" x2="${WIDTH - RIGHT_MARGIN}" y2="${TOP_MARGIN}" stroke="rgba(255,255,255,0.04)" stroke-dasharray="2,2" />
            <line x1="${LEFT_MARGIN}" y1="${TOP_MARGIN + PLOT_HEIGHT}" x2="${WIDTH - RIGHT_MARGIN}" y2="${TOP_MARGIN + PLOT_HEIGHT}" stroke="rgba(255,255,255,0.04)" stroke-dasharray="2,2" />
            <text x="${LEFT_MARGIN - 6}" y="${TOP_MARGIN + 4}" fill="rgba(255,255,255,0.3)" font-size="9px" text-anchor="end" font-weight="bold">${topLabel}</text>
            <text x="${LEFT_MARGIN - 6}" y="${TOP_MARGIN + PLOT_HEIGHT + 3}" fill="rgba(255,255,255,0.3)" font-size="9px" text-anchor="end" font-weight="bold">${bottomLabel}</text>
            <polyline points="${points.join(' ')}" fill="none" stroke="url(#${gradientId})" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
            ${circles.join('')}
        </svg>
    `;
}

/**
 * @description Gabor contrast-sensitivity chart. Values are contrast percentages;
 * the corridor is padded by 15 % of the spread, exactly like the reference.
 */
export function renderProgressChart(container: HTMLElement, points: { value: number }[], emptyText: string): void {
    if (!points || points.length < 2) {
        container.innerHTML = emptyMarkup(emptyText);
        return;
    }

    const values = points.slice(0, 10).reverse().map((point) => point.value);
    const datasetMax = Math.max(...values);
    const datasetMin = Math.min(...values);
    const spread = datasetMax - datasetMin;

    const padding = spread > 0 ? spread * 0.15 : 10;
    const maxVal = Math.min(100, Math.round(datasetMax + padding));
    const minVal = Math.max(1, Math.round(datasetMin - padding));
    const valRange = maxVal - minVal || 1;
    const stepX = PLOT_WIDTH / (values.length - 1);

    const polyline: string[] = [];
    const circles: string[] = [];

    values.forEach((value, index) => {
        const x = LEFT_MARGIN + index * stepX;
        const y = TOP_MARGIN + ((value - minVal) / valRange) * PLOT_HEIGHT;
        polyline.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        circles.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#22c55e" stroke="#1c2331" stroke-width="1.5" />`);
    });

    container.innerHTML = chartMarkup('chart-grad', '#22c55e', `${minVal}%`, `${maxVal}%`, polyline, circles);
}

/**
 * @description Stereopsis chart. Disparity values map 1 px (best) to the top and
 * 8 px to the bottom of the corridor.
 */
export function renderRdsProgressChart(container: HTMLElement, points: { value: number }[], emptyText: string): void {
    if (!points || points.length < 2) {
        container.innerHTML = emptyMarkup(emptyText);
        return;
    }

    const values = points.slice(0, 10).reverse().map((point) => point.value);
    const stepX = PLOT_WIDTH / (values.length - 1);

    const polyline: string[] = [];
    const circles: string[] = [];

    values.forEach((value, index) => {
        const x = LEFT_MARGIN + index * stepX;
        const y = TOP_MARGIN + ((value - 1) / 7.0) * PLOT_HEIGHT;
        polyline.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        circles.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#eab308" stroke="#1c2331" stroke-width="1.5" />`);
    });

    container.innerHTML = chartMarkup('rds-grad', '#eab308', '1px', '8px', polyline, circles);
}

/**
 * @description Vergence chart. Values are prism diopters; the corridor is at
 * least 5Δ tall so a flat alignment series stays readable.
 */
export function renderSynopProgressChart(container: HTMLElement, points: { value: number }[], emptyText: string): void {
    if (!points || points.length < 2) {
        container.innerHTML = emptyMarkup(emptyText);
        return;
    }

    const values = points.slice(0, 10).reverse().map((point) => point.value);
    const datasetMax = Math.max(...values);
    const maxVal = Math.max(datasetMax, 5.0);
    const stepX = PLOT_WIDTH / (values.length - 1);

    const polyline: string[] = [];
    const circles: string[] = [];

    values.forEach((value, index) => {
        const x = LEFT_MARGIN + index * stepX;
        const y = TOP_MARGIN + (value / maxVal) * PLOT_HEIGHT;
        polyline.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        circles.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#eab308" stroke="#1c2331" stroke-width="1.5" />`);
    });

    container.innerHTML = chartMarkup('synop-grad', '#eab308', '0.0Δ', `${maxVal.toFixed(1)}Δ`, polyline, circles);
}

/** @description Kept next to the renderers: the dashboard supplies diopters. */
export function pixelsToPrismDiopters(pixels: number): number {
    return pixels / PIXELS_PER_PRISM_DIOPTER;
}
