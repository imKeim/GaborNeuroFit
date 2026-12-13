/**
 * @file dashboard-import.test.ts
 * @description Consent gate of the clinical CSV import. `main` parsed a report, asked
 * `msgImportConfirm` and only wrote on Yes; the split facade must make that order the
 * only one the UI can take: `previewCsv` parses and writes nothing, `applyImport` is
 * the single write path and the repository keeps its UPSERT dedup, and a refused
 * report never produces sessions to apply.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { DashboardFacade } from '../app/useDashboard';
import type { GaborSession } from '../core/types/sessions';
import { sessionsToCsv } from '../core/dashboard/session-csv';

// Logic: memory-backed LocalStorage, the same harness the repository suite uses.
const localStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
        getItem: vi.fn((key: string) => store[key] || null),
        setItem: vi.fn((key: string, value: string) => {
            store[key] = value.toString();
        }),
        removeItem: vi.fn((key: string) => {
            delete store[key];
        }),
        clear: vi.fn(() => {
            store = {};
        }),
    };
})();

const gabor = (id: string, hour: number, contrast: number): GaborSession => ({
    id,
    userId: 'usr_import',
    timestamp: Date.UTC(2026, 10, 20, hour, 0, 0),
    protocol: 'occlusion',
    score: 7,
    total: 10,
    level: 2,
    contrast,
    speed: 'adaptive',
    isAnaglyph: false,
    balance: 30,
    lazyEyeSide: 'left',
    isFlickerEnabled: false,
    isCrowdingEnabled: false,
    isPeripheralEnabled: false,
    isPermanentCrossEnabled: false,
    flankerDistanceCoeff: 2,
});

const REPORT = sessionsToCsv([gabor('g1', 10, 45), gabor('g2', 11, 55)], {
    modeLabel: (protocol) => protocol.toUpperCase(),
});

let dashboard: DashboardFacade;

describe('dashboard CSV import consent gate', () => {
    beforeEach(async () => {
        vi.stubGlobal('localStorage', localStorageMock);
        localStorageMock.clear();
        vi.clearAllMocks();
        vi.resetModules();
        dashboard = (await import('../app/useDashboard')).useDashboard();
        dashboard.init('Default Patient');
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('parses a report without writing a single session', () => {
        const preview = dashboard.previewCsv(REPORT);

        expect(preview.error).toBeNull();
        expect(preview.sessions).toHaveLength(2);
        expect(preview.sessions[0]).toMatchObject({ protocol: 'gabor', score: 7, total: 10 });
        // The history stays untouched until the clinician answers Yes.
        expect(dashboard.sessions.value).toHaveLength(0);
    });

    it('writes the previewed sessions on apply', () => {
        const preview = dashboard.previewCsv(REPORT);
        const result = dashboard.applyImport(preview.sessions);

        expect(result.imported).toBe(2);
        expect(dashboard.sessions.value).toHaveLength(2);
        expect(dashboard.sessions.value.map((entry) => entry.id).sort()).toEqual([
            preview.sessions[0]?.sessionId,
            preview.sessions[1]?.sessionId,
        ].sort());
    });

    it('deduplicates a repeated batch instead of cloning rows', () => {
        const first = dashboard.applyImport(dashboard.previewCsv(REPORT).sessions);
        const second = dashboard.applyImport(dashboard.previewCsv(REPORT).sessions);

        expect(first.imported).toBe(2);
        expect(second.imported).toBe(2);
        // The repository UPSERTs by the deterministic session id: the same report twice
        // is still two sessions, never four.
        expect(dashboard.sessions.value).toHaveLength(2);
    });

    it('never hands a refused report to the write path', () => {
        const unknown = dashboard.previewCsv('Name,Phone\nIvan,123\n');
        const whitespace = dashboard.previewCsv('   \n\t\n');

        expect(unknown).toEqual({ sessions: [], error: 'headers' });
        expect(whitespace).toEqual({ sessions: [], error: 'empty' });

        // The UI rule enforced by the type: an error carries zero sessions.
        expect(dashboard.applyImport(unknown.sessions).imported).toBe(0);
        expect(dashboard.applyImport(whitespace.sessions).imported).toBe(0);
        expect(dashboard.sessions.value).toHaveLength(0);
    });
});
