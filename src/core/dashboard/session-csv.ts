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
 * @license GNU AGPL v3
 */

import type { EyeSide, GaborPreset } from '../types/clinical';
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
 * Legacy header spellings, `{ legacy: canonical }`. Written out explicitly rather
 * than paired positionally with {@link SESSION_CSV_HEADERS}, so reordering the
 * canonical list can never silently remap a column.
 *
 * - `LEGACY_RU_HEADERS`: `main:public/i18n/ru.json → csvHeaders` (19 columns).
 * - `LEGACY_EN_HEADERS`: `main:public/i18n/en.json → csvHeaders`; the legacy English
 *   export named the last column `RDS Disparity Threshold (px)`.
 */
export const LEGACY_RU_HEADERS: Readonly<Record<string, string>> = {
    'Дата': 'Date',
    'Режим': 'Mode',
    'Ленивый глаз': 'Lazy Eye Side',
    'Счет/Всего': 'Score/Total',
    'Точность %': 'Accuracy %',
    'Этап Габора': 'Gabor Stage',
    'Порог контраста %': 'Contrast Threshold %',
    'Балансир контраста %': 'Contrast Balancer %',
    'Фликкер 10Гц': '10Hz Flicker',
    'Дистракторы': 'Visual Crowding',
    'Периферийный сдвиг': 'Peripheral Shift',
    'Постоянный крест': 'Permanent Cross',
    'Девиация Synop X (px)': 'Synop Deviation X (px)',
    'Девиация Synop Y (px)': 'Synop Deviation Y (px)',
    'Начальная дистанция Synop (px)': 'Synop Start Distance (px)',
    'Результат': 'Outcome',
    'Размер точки RDS (px)': 'RDS Dot Size (px)',
    'Плотность RDS %': 'RDS Dot Density %',
    'Порог диспаратности RDS (px)': 'RDS Disparity (px)',
};

export const LEGACY_EN_HEADERS: Readonly<Record<string, string>> = {
    'RDS Disparity Threshold (px)': 'RDS Disparity (px)',
};

/** Every accepted header spelling, mapped to the canonical column name. */
const COLUMN_ALIASES = new Map<string, string>([
    ...SESSION_CSV_HEADERS.map((header): [string, string] => [header, header]),
    ...Object.entries(LEGACY_RU_HEADERS),
    ...Object.entries(LEGACY_EN_HEADERS),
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
    /**
     * Reverse of {@link CsvVocabulary.modeLabel}, supplied by the app layer because
     * the labels live in i18n. `main:parseAndImportCSV` read the Mode column back,
     * so a report exported by the app kept its therapy through a round trip; without
     * it every Gabor row would degrade to `custom`.
     */
    readonly protocolForLabel?: (label: string) => string | null;
}

/** Gabor protocols carried by {@link ImportedSession.preset}. */
const GABOR_PRESETS: readonly GaborPreset[] = ['occlusion', 'binocular', 'peripheral', 'blitz', 'flicker', 'custom'];

export interface ImportedSession {
    readonly sessionId: string;
    readonly timestamp: number;
    readonly protocol: 'gabor' | 'rds' | 'synoptophore';
    /** Gabor preset recovered from the Mode column; `custom` for the other modalities. */
    readonly preset: GaborPreset;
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
 * headers, the legacy English spelling and the exact legacy Russian vocabulary;
 * refuses any other schema and skips rows without a parseable date or without the
 * minimum data for a modality (as `main` did) rather than inventing a session.
 *
 * When the app supplies {@link CsvVocabulary.protocolForLabel}, the Mode cell names
 * the protocol and the Gabor preset. An unknown label falls back to the column
 * inference, exactly like a foreign exporter that never knew the vocabulary.
 */
export function parseSessionsCsv(text: string, vocabulary?: CsvVocabulary): CsvImportResult {
    const rows = parseCSV(text.replace(/^\uFEFF/, ''));
    if (rows.length === 0 || rows[0].every((cell) => cell === '')) return { sessions: [], error: 'empty' };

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

        // The export writes `toISOString` — UTC without a zone — and a zone-less
        // date-time is parsed as local, so a round trip used to shift by the UTC
        // offset. The app's canonical form is read as UTC; a value that already
        // carries `Z` or `±hh:mm` is left to the platform.
        const rawDate = cell(row, 'Date');
        const normalizedDate = rawDate.replace(' ', 'T');
        const timestamp = Date.parse(
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(normalizedDate) ? `${normalizedDate}Z` : normalizedDate
        );
        if (!Number.isFinite(timestamp)) continue;

        const cellScore = cell(row, 'Score/Total');
        const cellContrast = cell(row, 'Contrast Threshold %');

        const synopX = cell(row, 'Synop Deviation X (px)');
        const rdsSize = cell(row, 'RDS Dot Size (px)');

        /** The modality still needs its own data, whatever the Mode cell claims. */
        const hasCoreData = (protocol: ImportedSession['protocol']): boolean =>
            protocol === 'synoptophore'
                ? synopX !== ''
                : protocol === 'rds'
                  ? rdsSize !== ''
                  : cellScore !== '' && cellContrast !== '';

        // Gabor is the fallback only for a row that carries both of its core values,
        // so a truncated line cannot become a 0/0 session with default contrast.
        const inferred: ImportedSession['protocol'] | null =
            synopX !== '' ? 'synoptophore' : rdsSize !== '' ? 'rds' : cellScore !== '' && cellContrast !== '' ? 'gabor' : null;

        const labelledRaw = vocabulary?.protocolForLabel?.(cell(row, 'Mode')) ?? null;
        const labelledProtocol: ImportedSession['protocol'] | null =
            labelledRaw === 'rds' || labelledRaw === 'synoptophore'
                ? labelledRaw
                : labelledRaw !== null && GABOR_PRESETS.includes(labelledRaw as GaborPreset)
                  ? 'gabor'
                  : null;

        const protocol =
            labelledProtocol !== null && hasCoreData(labelledProtocol) ? labelledProtocol : inferred;
        if (protocol === null) continue;

        const preset: GaborPreset =
            protocol === 'gabor' && labelledProtocol === 'gabor' ? (labelledRaw as GaborPreset) : 'custom';

        const contrastRaw = cellContrast.replace('%', '');
        const contrast = contrastRaw === '' ? 0.5 : (Number.parseInt(contrastRaw, 10) || 50) / 100;

        const [scoreRaw, totalRaw] = cellScore.split('/');
        const score = Number.parseInt(scoreRaw ?? '0', 10) || 0;
        const total = Number.parseInt(totalRaw ?? '0', 10) || 0;

        const balanceRaw = cell(row, 'Contrast Balancer %').replace('%', '');
        const balance = balanceRaw === '' ? 0.3 : (Number.parseInt(balanceRaw, 10) || 30) / 100;

        const crowdingRaw = cell(row, 'Visual Crowding');
        const outcomeRaw = cell(row, 'Outcome').toLowerCase();

        const rdsDisparity = rdsSize === '' ? null : Number.parseInt(cell(row, 'RDS Disparity (px)'), 10) || null;
        const id = `imported_${timestamp}_${protocol}_${preset}_${score}_${total}_${rdsDisparity ?? 0}`;

        sessions.push({
            sessionId: id,
            timestamp,
            protocol,
            preset,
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
