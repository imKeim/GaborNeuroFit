/**
 * @file session-csv.ts
 * @description Clinical data interchange for the dashboard. Export uses canonical
 * English headers so a file exported in Russian still imports cleanly; import is
 * schema-driven and never trusts the file. The legacy build wrote localized headers
 * (`main:public/i18n/ru.json → csvHeaders`) but only read English ones, so its own
 * Russian export produced empty cells and bogus sessions. The legacy vocabulary is
 * therefore accepted as an exact alias set; anything else is refused outright.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import type { EyeSide } from '../types/clinical';
import type { GaborSession, RdsSession, SessionCore, SynoptophoreSession } from '../types/sessions';
import { parseCSV, serializeCSV } from '../io/csv';

export const SESSION_CSV_HEADERS = [
    'Date',
    'Mode',
    'Lazy Eye Side',
    'Score/Total',
    'Accuracy %',
    'Gabor Stage',
    'Contrast Threshold %',
    'Contrast Balancer %',
    '10Hz Flicker',
    'Visual Crowding',
    'Peripheral Shift',
    'Permanent Cross',
    'Synop Deviation X (px)',
    'Synop Deviation Y (px)',
    'Synop Start Distance (px)',
    'Outcome',
    'RDS Dot Size (px)',
    'RDS Dot Density %',
    'RDS Disparity (px)',
] as const;

/**
 * `main:public/i18n/ru.json → csvHeaders`, column for column with
 * {@link SESSION_CSV_HEADERS}. Exact strings: the old export is the only producer,
 * so the aliases are matched literally rather than by position.
 */
export const LEGACY_RU_HEADERS = [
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
] as const;

/** Every accepted header spelling, mapped to the canonical column name. */
const COLUMN_ALIASES = new Map<string, string>([
    ...SESSION_CSV_HEADERS.map((header): [string, string] => [header, header]),
    ...LEGACY_RU_HEADERS.map((header, position): [string, string] => [header, SESSION_CSV_HEADERS[position]]),
]);

export type CsvImportError = 'headers' | 'empty';

export interface CsvImportResult {
    /** Sessions that survived validation; empty whenever `error` is set. */
    readonly sessions: ImportedSession[];
    /** `'headers'` — the header row is not a known session schema; `'empty'` — no usable rows. */
    readonly error: CsvImportError | null;
}

export interface CsvVocabulary {
    /** Localized protocol label written into the Mode column. */
    readonly modeLabel: (protocol: string) => string;
}

export interface ImportedSession {
    readonly sessionId: string;
    readonly timestamp: number;
    readonly protocol: 'gabor' | 'rds' | 'synoptophore';
    readonly score: number;
    readonly total: number;
    readonly level: number;
    readonly contrast: number;
    readonly balance: number;
    readonly lazyEyeSide: EyeSide;
    readonly isFlicker: boolean;
    readonly isCrowding: boolean;
    readonly isPeripheral: boolean;
    readonly isPermanentCross: boolean;
    readonly flankerDistanceCoeff: number;
    readonly targetX: number | null;
    readonly targetY: number | null;
    readonly startDistance: number | null;
    readonly outcome: 'success' | 'slip' | null;
    readonly rdsDotSize: number | null;
    readonly rdsDensity: number | null;
    readonly rdsDisparity: number | null;
}

const formatDate = (timestamp: number): string => new Date(timestamp).toISOString().slice(0, 19).replace('T', ' ');

const percent = (value: number | undefined): string => `${Math.round(value ?? 0)}%`;

/** Builds one canonical CSV row for a stored session. */
function rowFor(session: SessionCore, vocabulary: CsvVocabulary): unknown[] {
    const mode = vocabulary.modeLabel(session.protocol);
    const eye = (session as GaborSession).lazyEyeSide?.toUpperCase() ?? 'LEFT';
    const base = [formatDate(session.timestamp), mode, eye];

    if (session.protocol === 'synoptophore') {
        const entry = session as SynoptophoreSession;
        return [
            ...base,
            '', '', '', '', '',
            entry.synopFlickerActive ? 'ON' : 'OFF',
            'OFF', 'OFF', 'OFF',
            entry.synopTargetX ?? 0,
            entry.synopTargetY ?? 0,
            Math.round(entry.synopStartDistance ?? 0),
            (entry.synopOutcome ?? 'slip').toUpperCase(),
            '', '', '',
        ];
    }

    if (session.protocol === 'rds') {
        const entry = session as RdsSession;
        const accuracy = entry.total > 0 ? ((entry.score / entry.total) * 100).toFixed(1) : '0';
        return [
            ...base,
            `${entry.score}/${entry.total}`,
            `${accuracy}%`,
            entry.level,
            '', '',
            'OFF', 'OFF', 'OFF', 'OFF',
            '', '', '', 'FUSED',
            entry.rdsDotSize,
            percent((entry.rdsDensity ?? 0) * 100),
            entry.rdsDisparity,
        ];
    }

    const entry = session as GaborSession;
    const accuracy = entry.total > 0 ? ((entry.score / entry.total) * 100).toFixed(1) : '0';
    return [
        ...base,
        `${entry.score}/${entry.total}`,
        `${accuracy}%`,
        entry.level,
        percent(entry.contrast),
        percent(entry.balance),
        entry.isFlickerEnabled ? 'ON' : 'OFF',
        entry.isCrowdingEnabled ? (entry.flankerDistanceCoeff === 4 ? 'ON (Far 4x)' : 'ON (Close 2x)') : 'OFF',
        entry.isPeripheralEnabled ? 'ON' : 'OFF',
        entry.isPermanentCrossEnabled ? 'ON' : 'OFF',
        '', '', '', '', '', '', '',
    ];
}

export function sessionsToCsv(sessions: readonly SessionCore[], vocabulary: CsvVocabulary): string {
    return serializeCSV(SESSION_CSV_HEADERS, sessions.map((session) => rowFor(session, vocabulary)));
}

/**
 * Maps the header row to canonical column positions. The file is accepted only
 * when every header resolves to a distinct known column and all 19 are present,
 * so an unknown or truncated schema is refused instead of read as empty cells.
 */
function resolveColumns(headers: readonly string[]): Map<string, number> | null {
    const columns = new Map<string, number>();

    for (const [position, header] of headers.entries()) {
        const canonical = COLUMN_ALIASES.get(header);
        if (canonical === undefined || columns.has(canonical)) return null;
        columns.set(canonical, position);
    }

    return columns.size === SESSION_CSV_HEADERS.length ? columns : null;
}

/**
 * Parses a clinical CSV into importable payloads. Accepts the canonical English
 * headers and the exact legacy Russian vocabulary; refuses any other schema and
 * skips rows without a parseable date (as `main` did) rather than inventing one.
 */
export function parseSessionsCsv(text: string): CsvImportResult {
    const rows = parseCSV(text.replace(/^\uFEFF/, ''));
    if (rows.length === 0) return { sessions: [], error: 'empty' };

    const columns = resolveColumns(rows[0]);
    if (!columns) return { sessions: [], error: 'headers' };

    const cell = (row: string[], column: string): string => {
        const position = columns.get(column);
        return position === undefined ? '' : (row[position] ?? '');
    };

    const sessions: ImportedSession[] = [];

    for (let line = 1; line < rows.length; line++) {
        const row = rows[line];
        if (row.length < 3) continue;

        const timestamp = Date.parse(cell(row, 'Date').replace(' ', 'T'));
        if (!Number.isFinite(timestamp)) continue;

        const [scoreRaw, totalRaw] = cell(row, 'Score/Total').split('/');
        const score = Number.parseInt(scoreRaw ?? '0', 10) || 0;
        const total = Number.parseInt(totalRaw ?? '0', 10) || 0;

        const synopX = cell(row, 'Synop Deviation X (px)');
        const rdsSize = cell(row, 'RDS Dot Size (px)');
        const protocol: ImportedSession['protocol'] = synopX !== '' ? 'synoptophore' : rdsSize !== '' ? 'rds' : 'gabor';

        const balanceRaw = cell(row, 'Contrast Balancer %').replace('%', '');
        const balance = balanceRaw === '' ? 0.3 : (Number.parseInt(balanceRaw, 10) || 30) / 100;

        const contrastRaw = cell(row, 'Contrast Threshold %').replace('%', '');
        const contrast = contrastRaw === '' ? 0.5 : (Number.parseInt(contrastRaw, 10) || 50) / 100;

        const crowdingRaw = cell(row, 'Visual Crowding');
        const outcomeRaw = cell(row, 'Outcome').toLowerCase();

        const rdsDisparity = rdsSize === '' ? null : Number.parseInt(cell(row, 'RDS Disparity (px)'), 10) || null;
        const id = `imported_${timestamp}_${protocol}_${score}_${total}_${rdsDisparity ?? 0}`;

        sessions.push({
            sessionId: id,
            timestamp,
            protocol,
            score,
            total,
            level: Number.parseInt(cell(row, 'Gabor Stage'), 10) || 1,
            contrast,
            balance,
            lazyEyeSide: cell(row, 'Lazy Eye Side').toLowerCase() === 'right' ? 'right' : 'left',
            isFlicker: cell(row, '10Hz Flicker') === 'ON',
            isCrowding: crowdingRaw.includes('ON'),
            isPeripheral: cell(row, 'Peripheral Shift') === 'ON',
            isPermanentCross: cell(row, 'Permanent Cross') === 'ON',
            flankerDistanceCoeff: crowdingRaw.includes('Far') ? 4 : 2,
            targetX: synopX === '' ? null : Number.parseInt(synopX, 10) || 0,
            targetY: synopX === '' ? null : Number.parseInt(cell(row, 'Synop Deviation Y (px)'), 10) || 0,
            startDistance: synopX === '' ? null : Number.parseFloat(cell(row, 'Synop Start Distance (px)')) || 0,
            outcome: synopX === '' ? null : outcomeRaw === 'success' ? 'success' : 'slip',
            rdsDotSize: rdsSize === '' ? null : Number.parseInt(rdsSize, 10) || 4,
            rdsDensity: rdsSize === '' ? null : (Number.parseFloat(cell(row, 'RDS Dot Density %').replace('%', '')) || 50) / 100,
            rdsDisparity,
        });
    }

    if (sessions.length === 0) return { sessions: [], error: 'empty' };

    return { sessions, error: null };
}
