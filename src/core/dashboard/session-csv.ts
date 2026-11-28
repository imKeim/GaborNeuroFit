/**
 * @file session-csv.ts
 * @description Clinical data interchange for the dashboard. Export uses canonical
 * English headers so a file exported in Russian still imports cleanly; import is
 * schema-driven and never trusts the file.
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

/** Parses a clinical CSV into importable payloads. Unknown columns are ignored. */
export function parseSessionsCsv(text: string): ImportedSession[] {
    const rows = parseCSV(text);
    if (rows.length < 2) return [];

    const headers = rows[0];
    const index = new Map<string, number>();
    headers.forEach((header, position) => index.set(header, position));

    const cell = (row: string[], column: string): string => {
        const position = index.get(column);
        return position === undefined ? '' : (row[position] ?? '');
    };

    const sessions: ImportedSession[] = [];

    for (let line = 1; line < rows.length; line++) {
        const row = rows[line];
        if (row.length < 3) continue;

        const rawDate = cell(row, 'Date');
        let timestamp = Date.parse(rawDate.replace(' ', 'T'));
        if (!Number.isFinite(timestamp)) timestamp = Date.now() - (rows.length - line) * 60000;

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

    return sessions;
}
