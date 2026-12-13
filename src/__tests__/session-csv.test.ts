/**
 * @file session-csv.test.ts
 * @description Round-trip of the clinical CSV in all three modalities, plus the
 * legacy Russian header vocabulary and the refusal of unknown files.
 */

import { describe, it, expect } from 'vitest';
import { parseSessionsCsv, sessionsToCsv, SESSION_CSV_HEADERS, type CsvVocabulary } from '../core/dashboard/session-csv';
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

/** One 19-cell row with only the listed positions filled. */
const rowWith = (filled: Partial<Record<number, string>>): string =>
    SESSION_CSV_HEADERS.map((_, position) => filled[position] ?? '').join(',');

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

    it('imports a main-era English export whose disparity header was renamed', () => {
        // `main:public/i18n/en.json` wrote the last column as 'RDS Disparity Threshold (px)'.
        const csv = sessionsToCsv(sessions, vocabulary).replace('RDS Disparity (px)', 'RDS Disparity Threshold (px)');
        const canonical = parseSessionsCsv(sessionsToCsv(sessions, vocabulary));
        const legacy = parseSessionsCsv(csv);

        expect(legacy.error).toBeNull();
        expect(legacy.sessions).toEqual(canonical.sessions);
    });

    it('refuses a truncated row instead of inventing a 0/0 session', () => {
        const header = SESSION_CSV_HEADERS.join(',');
        expect(parseSessionsCsv(`${header}\n2026-11-20 10:30:00,OCCLUDER,LEFT`)).toEqual({
            sessions: [], error: 'empty',
        });
        expect(parseSessionsCsv(`${header}\n2026-11-20 10:30:00,,`)).toEqual({
            sessions: [], error: 'empty',
        });
    });

    it('imports a minimal exported gabor row', () => {
        const row = rowWith({ 0: '2026-11-20 10:30:00', 1: 'OCCLUDER', 2: 'LEFT', 3: '5/10', 5: '2', 6: '40%' });
        const result = parseSessionsCsv(`${SESSION_CSV_HEADERS.join(',')}\n${row}`);

        expect(result.error).toBeNull();
        expect(result.sessions).toHaveLength(1);
        expect(result.sessions[0]).toMatchObject({ protocol: 'gabor', score: 5, total: 10, level: 2, contrast: 0.4 });
    });

    it('reports a whitespace-only file as empty', () => {
        expect(parseSessionsCsv('   \n\t\n')).toEqual({ sessions: [], error: 'empty' });
    });

    it('refuses a duplicated header column', () => {
        const headers = SESSION_CSV_HEADERS.join(',').replace('Accuracy %', 'Score/Total');
        expect(parseSessionsCsv(`${headers}\n`)).toEqual({ sessions: [], error: 'headers' });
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

/**
 * The export writes `toISOString` — UTC without a zone. A zone-less date-time is
 * parsed as local by `Date.parse`, so a naive round trip shifted every session by
 * the machine's UTC offset. The app's canonical form is now read as UTC; any value
 * that already carries a zone is left to the platform.
 */
describe('clinical session CSV: date interpretation', () => {
    it('round-trips the exported UTC timestamp unchanged', () => {
        const timestamp = Date.UTC(2026, 11, 12, 10, 30, 0);
        const result = parseSessionsCsv(sessionsToCsv([{ ...gabor, timestamp }], vocabulary));

        expect(result.error).toBeNull();
        expect(result.sessions[0].timestamp).toBe(timestamp);
    });

    it('reads a legacy app row without a zone as that UTC instant', () => {
        const row = rowWith({ 0: '2026-12-12 10:30:00', 1: 'OCCLUDER', 2: 'LEFT', 3: '5/10', 5: '2', 6: '40%' });
        const result = parseSessionsCsv(`${SESSION_CSV_HEADERS.join(',')}\n${row}`);

        expect(result.error).toBeNull();
        expect(result.sessions[0].timestamp).toBe(Date.UTC(2026, 11, 12, 10, 30, 0));
    });

    it.each(['2026-12-12T10:30:00Z', '2026-12-12T10:30:00+03:00'])(
        'leaves an explicit zone (%s) alone instead of double-shifting it',
        (value) => {
            const row = rowWith({ 0: value, 1: 'OCCLUDER', 2: 'LEFT', 3: '5/10', 5: '2', 6: '40%' });
            const result = parseSessionsCsv(`${SESSION_CSV_HEADERS.join(',')}\n${row}`);

            expect(result.error).toBeNull();
            expect(result.sessions[0].timestamp).toBe(Date.parse(value));
        }
    );
});

/**
 * `main:src/controller/dashboard.ts → parseAndImportCSV` read the compact preset
 * label of the Mode column, so a report exported by the app kept its therapy after
 * a round trip. The vocabulary is the same one export uses, passed by the app layer:
 * the core never hardcodes a localized string.
 */
describe('clinical session CSV: Mode vocabulary', () => {
    const LABELS: Record<string, string> = {
        occlusion: '🩹 Повязка',
        binocular: '🕶️ 3D Баланс',
        peripheral: '🎯 3D Перифер.',
        blitz: '⚡ Блиц',
        flicker: '🌀 3D Фликкер',
        custom: '⚙️ Ручной',
        rds: '🌫️ Стереограмма',
        synoptophore: '🧲 Вергенция',
    };

    const labelled: CsvVocabulary = {
        modeLabel: (protocol) => LABELS[protocol] ?? protocol,
        protocolForLabel: (label) => Object.keys(LABELS).find((protocol) => LABELS[protocol] === label) ?? null,
    };

    const withPreset = (preset: GaborSession['protocol']): GaborSession => ({ ...gabor, id: `g_${preset}`, protocol: preset });

    it.each(['occlusion', 'binocular', 'peripheral', 'blitz', 'flicker', 'custom'] as const)(
        'restores the %s preset from its compact label',
        (preset) => {
            const result = parseSessionsCsv(sessionsToCsv([withPreset(preset)], labelled), labelled);

            expect(result.error).toBeNull();
            expect(result.sessions[0]).toMatchObject({ protocol: 'gabor', preset, score: 7, total: 10 });
        }
    );

    it('restores the RDS and synoptophore protocols from their labels', () => {
        const result = parseSessionsCsv(sessionsToCsv([rds, synop], labelled), labelled);

        expect(result.sessions.map((session) => session.protocol)).toEqual(['rds', 'synoptophore']);
    });

    it('keeps the label on export and returns an unknown label to the column inference', () => {
        const csv = sessionsToCsv([withPreset('blitz')], labelled);
        expect(csv).toContain('⚡ Блиц');

        // A foreign exporter named the mode something the vocabulary does not know:
        // the modality still comes from the columns, the preset becomes custom.
        const foreign = csv.replace('⚡ Блиц', 'OCCLUDER');
        const result = parseSessionsCsv(foreign, labelled);
        expect(result.sessions[0]).toMatchObject({ protocol: 'gabor', preset: 'custom' });
    });

    it('produces a stable identifier that includes the preset', () => {
        const occlusion = parseSessionsCsv(sessionsToCsv([withPreset('occlusion')], labelled), labelled).sessions[0];
        const blitz = parseSessionsCsv(sessionsToCsv([withPreset('blitz')], labelled), labelled).sessions[0];

        expect(occlusion.sessionId).not.toBe(blitz.sessionId);
    });
});
