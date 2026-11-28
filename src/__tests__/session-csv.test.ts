/**
 * @file session-csv.test.ts
 * @description Round-trip of the clinical CSV in all three modalities, plus the
 * legacy Russian header vocabulary and the refusal of unknown files.
 */

import { describe, it, expect } from 'vitest';
import { parseSessionsCsv, sessionsToCsv, type CsvVocabulary } from '../core/dashboard/session-csv';
import type { GaborSession, RdsSession, SessionCore, SynoptophoreSession } from '../core/types/sessions';

const vocabulary: CsvVocabulary = { modeLabel: (protocol) => protocol.toUpperCase() };

const gabor: GaborSession = {
    id: 'g1', userId: 'u', timestamp: Date.UTC(2026, 10, 20, 10, 30, 0), protocol: 'occlusion',
    score: 7, total: 10, level: 2, contrast: 45, speed: 'adaptive', isAnaglyph: false, balance: 30,
    lazyEyeSide: 'right', isFlickerEnabled: true, isCrowdingEnabled: true, isPeripheralEnabled: false,
    isPermanentCrossEnabled: true, flankerDistanceCoeff: 4,
};

const rds: RdsSession = {
    id: 'r1', userId: 'u', timestamp: Date.UTC(2026, 10, 21, 12, 0, 0), protocol: 'rds',
    score: 5, total: 8, level: 3, isAnaglyph: true, balance: 30, lazyEyeSide: 'left',
    rdsDotSize: 4, rdsDensity: 0.5, rdsDisparity: 2,
};

const synop: SynoptophoreSession = {
    id: 's1', userId: 'u', timestamp: Date.UTC(2026, 10, 22, 9, 15, 0), protocol: 'synoptophore',
    synopTargetX: 8, synopTargetY: 2, synopStartDistance: 20, synopOutcome: 'slip', speed: 2500,
    isAnaglyph: true, balance: 30, lazyEyeSide: 'left', synopFlickerActive: true,
};

const sessions: SessionCore[] = [gabor, rds, synop];

/** Exact strings of `main:public/i18n/ru.json → csvHeaders`, in the canonical order. */
const LEGACY_HEADERS = [
    'Дата',
    'Режим',
    'Ленивый глаз',
    'Счет/Всего',
    'Точность %',
    'Этап Габора',
    'Порог контраста %',
    'Балансир контраста %',
    'Фликкер 10Гц',
    'Дистракторы',
    'Периферийный сдвиг',
    'Постоянный крест',
    'Девиация Synop X (px)',
    'Девиация Synop Y (px)',
    'Начальная дистанция Synop (px)',
    'Результат',
    'Размер точки RDS (px)',
    'Плотность RDS %',
    'Порог диспаратности RDS (px)',
];

const asLegacy = (csv: string): string => {
    const [, ...rows] = csv.replace(/^\uFEFF/, '').split('\n');
    return [LEGACY_HEADERS.join(','), ...rows].join('\n');
};

describe('clinical session CSV', () => {
    it('exports every modality and imports the same values back', () => {
        const result = parseSessionsCsv(sessionsToCsv(sessions, vocabulary));
        expect(result.error).toBeNull();
        expect(result.sessions).toHaveLength(3);

        const [importedGabor, importedRds, importedSynop] = result.sessions;
        expect(importedGabor).toMatchObject({
            protocol: 'gabor', score: 7, total: 10, level: 2, contrast: 0.45, lazyEyeSide: 'right',
            isFlicker: true, isCrowding: true, isPermanentCross: true, flankerDistanceCoeff: 4,
        });
        expect(importedRds).toMatchObject({ protocol: 'rds', rdsDotSize: 4, rdsDisparity: 2, rdsDensity: 0.5 });
        expect(importedSynop).toMatchObject({ protocol: 'synoptophore', targetX: 8, targetY: 2, outcome: 'slip' });
    });

    it('imports a legacy Russian export into the same values as the English one', () => {
        const canonical = parseSessionsCsv(sessionsToCsv(sessions, vocabulary));
        const legacy = parseSessionsCsv(asLegacy(sessionsToCsv(sessions, vocabulary)));

        expect(legacy.error).toBeNull();
        expect(legacy.sessions).toHaveLength(3);
        expect(legacy.sessions).toEqual(canonical.sessions);
    });

    it('maps Russian columns by header name, not by position', () => {
        const lines = asLegacy(sessionsToCsv([gabor], vocabulary)).split('\n');
        const swap = (row: string[]): string[] => {
            const copy = [...row];
            [copy[3], copy[4]] = [copy[4], copy[3]];
            return copy;
        };
        // A real Excel reorder: 'Счет/Всего' and 'Точность %' swapped everywhere.
        const reordered = lines.map((line) => swap(line.split(',')).join(',')).join('\n');

        const result = parseSessionsCsv(reordered);
        expect(result.error).toBeNull();
        expect(result.sessions[0]).toMatchObject({ score: 7, total: 10, protocol: 'gabor' });
    });

    it('refuses an unknown header set instead of inventing sessions', () => {
        const result = parseSessionsCsv('Name,Phone\nIvan,123\n');
        expect(result).toEqual({ sessions: [], error: 'headers' });
    });

    it('skips a row that has no parseable date', () => {
        const lines = sessionsToCsv([gabor, rds], vocabulary).replace(/^\uFEFF/, '').split('\n');
        const cells = lines[1].split(',');
        cells[0] = 'not a date';
        lines[1] = cells.join(',');

        const result = parseSessionsCsv(lines.join('\n'));
        expect(result.error).toBeNull();
        expect(result.sessions).toHaveLength(1);
        expect(result.sessions[0].protocol).toBe('rds');
    });

    it('reports an empty file or a header-only file', () => {
        expect(parseSessionsCsv('')).toEqual({ sessions: [], error: 'empty' });
        expect(parseSessionsCsv(`${LEGACY_HEADERS.join(',')}\n`)).toEqual({ sessions: [], error: 'empty' });
    });

    it('keeps deterministic identifiers so a repeated import is stable', () => {
        const csv = sessionsToCsv(sessions, vocabulary);
        const first = parseSessionsCsv(csv).sessions.map((session) => session.sessionId);
        const second = parseSessionsCsv(csv).sessions.map((session) => session.sessionId);
        expect(first).toEqual(second);
    });
});
