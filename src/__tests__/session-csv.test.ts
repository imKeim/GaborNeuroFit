/**
 * @file session-csv.test.ts
 * @description Round-trip of the clinical CSV in all three modalities.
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

describe('clinical session CSV', () => {
    it('exports every modality and imports the same values back', () => {
        const parsed = parseSessionsCsv(sessionsToCsv(sessions, vocabulary));
        expect(parsed).toHaveLength(3);

        const [importedGabor, importedRds, importedSynop] = parsed;
        expect(importedGabor).toMatchObject({
            protocol: 'gabor', score: 7, total: 10, level: 2, contrast: 0.45, lazyEyeSide: 'right',
            isFlicker: true, isCrowding: true, isPermanentCross: true, flankerDistanceCoeff: 4,
        });
        expect(importedRds).toMatchObject({ protocol: 'rds', rdsDotSize: 4, rdsDisparity: 2, rdsDensity: 0.5 });
        expect(importedSynop).toMatchObject({ protocol: 'synoptophore', targetX: 8, targetY: 2, outcome: 'slip' });
    });

    it('keeps deterministic identifiers so a repeated import is stable', () => {
        const csv = sessionsToCsv(sessions, vocabulary);
        const first = parseSessionsCsv(csv).map((session) => session.sessionId);
        const second = parseSessionsCsv(csv).map((session) => session.sessionId);
        expect(first).toEqual(second);
    });

    it('ignores malformed input instead of throwing', () => {
        expect(parseSessionsCsv('')).toEqual([]);
        expect(parseSessionsCsv('Date,Mode\n')).toEqual([]);
    });
});
