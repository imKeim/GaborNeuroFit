/**
 * @file leaderboard.ts
 * @description Session leaderboards of the legacy dashboard. Ported from
 * `main:src/ui/screen.ts` (updateLeaderboard / updateSynopLeaderboard /
 * updateRdsLeaderboard / getCompactPresetLabel), including the inline styles of
 * the reference rows, because the dashboard screenshot is compared pixel by pixel.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { GaborSession, RdsSession, SynoptophoreSession } from '../../core/types/sessions';

/** @description Same contract as the i18n `t` used by the reference controller. */
export type Translator = (key: string, named?: Record<string, unknown>) => string;

const PIXELS_PER_PRISM_DIOPTER = 16.0;

/**
 * The reference interpolated `{key}` itself; vue-i18n already owns named
 * interpolation, so templates are passed to `t` together with their values.
 * Reading them without values would drop the placeholders before substitution.
 */

/** @description Compact mode tag of the reference leaderboard header. */
export function getCompactPresetLabel(mode: string, t: Translator): string {
    const key = 'lblCompactPreset' + mode.charAt(0).toUpperCase() + mode.slice(1);
    return t(key) || mode;
}

/** @description Localized flash speed ("Adapt." or "350 ms"). */
function getSpeedName(speed: string, t: Translator): string {
    if (speed === 'adaptive') return t('unitMsAdaptive') || 'Adapt.';
    return `${speed}${t('unitMs') || 'ms'}`;
}

/** @description Reference date label: `Sep 9, 02:13 PM` style, minute precision. */
function formatDate(timestamp: number | undefined, lang: string): string {
    if (!timestamp) return '00:00';
    return new Date(timestamp).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function emptyItem(t: Translator): string {
    return `<li class="leaderboard-item" style="justify-content: center; color: #cbd5e1; text-align: center; padding: 14px 0;">${t('noHistory') || 'No history'}</li>`;
}

/** @description Row shell shared by all three modalities. */
function itemMarkup(index: number, date: string, mode: string, line2: string, line3: string): string {
    return `
            <li class="leaderboard-item" style="flex-direction: column; align-items: flex-start; gap: 4px; padding-bottom: 8px; margin-bottom: 4px; border-bottom: 1px solid rgba(255,255,255,0.05);">
                <div style="width: 100%; display: flex; justify-content: space-between; font-weight: bold; color: rgba(255,255,255,0.4); font-size: 11px;">
                    <span>#${index + 1} (${date})</span>
                    <span>${mode}</span>
                </div>
                <div style="font-size: 13px; color: #f1f3f9; font-weight: 500; line-height: 1.35; word-wrap: break-word;">
                    ${line2}
                </div>
                <div style="font-size: 11px; color: #a1a1aa; line-height: 1.35; word-wrap: break-word; width: 100%;">
                    ${line3}
                </div>
            </li>
        `;
}

/** @description Gabor history, newest first, with the score, stage and exposure. */
export function updateLeaderboard(
    list: HTMLElement | null,
    history: GaborSession[],
    t: Translator,
    currentLang: string
): void {
    if (!list) return;
    if (history.length === 0) {
        list.innerHTML = emptyItem(t);
        return;
    }

    list.innerHTML = history
        .map((item, index) => {
            const protocol = item.protocol || 'custom';
            const speed = item.speed || 'adaptive';
            const isAnaglyph = item.isAnaglyph !== undefined ? item.isAnaglyph : true;
            const balance = item.balance !== undefined ? item.balance : 30;
            const date = formatDate(item.timestamp, currentLang);
            const eye = item.lazyEyeSide === 'right'
                ? (currentLang === 'ru' ? 'П' : 'R')
                : (currentLang === 'ru' ? 'Л' : 'L');

            const line2 = t('gaborLeaderboardStats', {
                score: item.score,
                total: item.total,
                level: item.level,
                contrast: item.contrast,
                eye,
            });

            const line3 = t('gaborLeaderboardDetails', {
                speed: getSpeedName(speed, t),
                balance: isAnaglyph
                    ? `${balance}%`
                    : (t('optAutonextOff') ? t('optAutonextOff').split(' ')[0] : 'Off'),
            });

            return itemMarkup(index, date, getCompactPresetLabel(protocol, t), line2, line3);
        })
        .join('');
}

/** @description Synoptophore history: deviation in pixels and prism diopters. */
export function updateSynopLeaderboard(
    list: HTMLElement | null,
    history: SynoptophoreSession[],
    t: Translator,
    currentLang: string
): void {
    if (!list) return;
    if (history.length === 0) {
        list.innerHTML = emptyItem(t);
        return;
    }

    list.innerHTML = history
        .map((item, index) => {
            const targetX = item.synopTargetX !== undefined ? item.synopTargetX : 0;
            const targetY = item.synopTargetY !== undefined ? item.synopTargetY : 0;
            const startDist = item.synopStartDistance || 1;
            const outcome = item.synopOutcome || 'slip';

            const pdX = (Math.abs(targetX) / PIXELS_PER_PRISM_DIOPTER).toFixed(2);
            const pdY = (Math.abs(targetY) / PIXELS_PER_PRISM_DIOPTER).toFixed(2);
            const signX = targetX > 0 ? '+' : targetX < 0 ? '-' : '';
            const signY = targetY > 0 ? '+' : targetY < 0 ? '-' : '';

            const date = formatDate(item.timestamp, currentLang);
            const currentDist = Math.sqrt(targetX * targetX + targetY * targetY);
            const percent = Math.max(0, Math.min(100, Math.round(100 * (1 - currentDist / startDist))));

            const outcomeText = outcome === 'success'
                ? t('synopSuccessOutcome')
                : t('synopSlipOutcome', {
                      current: Math.round(currentDist),
                      percent,
                      start: Math.round(startDist),
                  });

            const line2 = t('synopLeaderboardStats', {
                signX,
                x: Math.abs(targetX),
                pdX,
                signY,
                y: Math.abs(targetY),
                pdY,
            });

            return itemMarkup(index, date, getCompactPresetLabel('synoptophore', t), line2, outcomeText);
        })
        .join('');
}

/** @description Stereopsis history: score, stage, disparity and noise settings. */
export function updateRdsLeaderboard(
    list: HTMLElement | null,
    history: RdsSession[],
    t: Translator,
    currentLang: string
): void {
    if (!list) return;
    if (history.length === 0) {
        list.innerHTML = emptyItem(t);
        return;
    }

    list.innerHTML = history
        .map((item, index) => {
            const dotSize = item.rdsDotSize || 4;
            const density = item.rdsDensity ? Math.round(item.rdsDensity * 100) : 50;
            const disparity = item.rdsDisparity || 4;
            const level = item.level || 1;
            const date = formatDate(item.timestamp, currentLang);

            const line2 = t('rdsLeaderboardStats', {
                score: item.score,
                total: item.total,
                level,
                disparity,
            });

            const line3 = t('rdsLeaderboardDetails', { size: dotSize, density });

            return itemMarkup(index, date, getCompactPresetLabel('rds', t), line2, line3);
        })
        .join('');
}
