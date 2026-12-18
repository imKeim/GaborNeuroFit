/**
 * @file repository.test.ts
 * @description Persistence Layer and Relational Database Integrity suite.
 * Guarantees that patient profiles and polymorphic session data are 
 * serialized without data loss or foreign key collisions.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DataRepository } from '../store/repository';

// Logic: Providing a memory-based LocalStorage mock for the Node.js runner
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
        })
    };
})();

describe('DataRepository Integrity Operations', () => {
    beforeEach(() => {
        // Step: Intercept global storage calls and route to RAM mock
        vi.stubGlobal('localStorage', localStorageMock);
        localStorageMock.clear();
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    /* Context: Database hydration and referential integrity */

    it('Should bootstrap a default profile gracefully if completely empty', () => {
        DataRepository.init({ defaultPatientName: 'Root Patient' });

        const profiles = DataRepository.getProfiles();
        expect(profiles.length).toBe(1);
        expect(profiles[0].name).toBe('Root Patient');

        const activeUid = DataRepository.getActiveProfileId();
        expect(activeUid).toBe(profiles[0].id);
    });

    /** @architecture Validates cascading purge protocol */
    it('Should perform destructive Cascading Deletes cleanly avoiding DB leaks', () => {
        DataRepository.init();
        const p1 = DataRepository.getProfiles()[0];
        const p2 = DataRepository.createProfile('Secondary Patient');

        expect(p2).not.toBeNull();
        if (!p2) return;

        // Step: Injecting sessions strictly mapped to specific profile UUIDs
        DataRepository.setActiveProfileId(p1.id);
        DataRepository.saveSession({ sessionId: 'session_A', protocol: 'occlusion' });

        DataRepository.setActiveProfileId(p2.id);
        DataRepository.saveSession({ sessionId: 'session_B', protocol: 'occlusion' });
        DataRepository.saveSession({ sessionId: 'session_C', protocol: 'occlusion' });

        expect(DataRepository.getAllSessions().length).toBe(3);

        // Step: Initiate relational cascade elimination
        DataRepository.deleteProfile(p2.id);

        // Clinical: p2's history must vanish, while p1's record must survive
        const remainingSessions = DataRepository.getAllSessions();
        expect(remainingSessions.length).toBe(1);
        expect(remainingSessions[0].id).toBe('session_A');
    });

    it('Should refuse to delete the very last profile to prevent empty DB crashes', () => {
        DataRepository.init();
        const p1 = DataRepository.getProfiles()[0];
        const deleteSuccess = DataRepository.deleteProfile(p1.id);

        expect(deleteSuccess).toBe(false); 
        expect(DataRepository.getProfiles().length).toBe(1); 
    });

    /* Context: Modality-specific payload serialization */

    /** @architecture Verifies polymorphic factory stripping logic */
    it('Should strictly isolate Polymorphic fields during payload serialization', () => {
        DataRepository.init();

        // Step: Pushing a Synoptophore payload with Gabor-specific pollution
        DataRepository.saveSession({
            sessionId: 'synop_123',
            protocol: 'synoptophore',
            targetX: -15,
            targetY: 0,
            outcome: 'success',
            contrast: 0.99, // Polluting field
            rdsDensity: 0.75 // Polluting field
        });

        const savedItem = DataRepository.getAllSessions()[0] as any;

        // Logic: Assert that irrelevant fields were stripped by the factory
        expect(savedItem.synopTargetX).toBe(-15);
        expect(savedItem.contrast).toBeUndefined();
        expect(savedItem.rdsDensity).toBeUndefined();
    });

    /* Context: Deterministic data deduplication (UPSERT) */

    it('Should cleanly UPSERT existing sessions preventing chronological duplicates', () => {
        DataRepository.init();
        const sharedId = 'duplicate_session_x';

        // Step: Writing record and then overwriting with modified data
        DataRepository.saveSession({ sessionId: sharedId, protocol: 'occlusion', score: 10 });
        DataRepository.saveSession({ sessionId: sharedId, protocol: 'occlusion', score: 55 });

        const activeSessions = DataRepository.getAllSessions();

        // Logic: Array length must remain 1, preventing historical bloat
        expect(activeSessions.length).toBe(1);
        expect((activeSessions[0] as any).score).toBe(55);
    });

    /* Context: Imported reports keep the date written in the file */

    it('Should keep an explicit timestamp and stamp now only when it is absent', () => {
        DataRepository.init();
        const importedAt = Date.UTC(2025, 9, 9, 9, 53, 20);

        DataRepository.saveSession({ sessionId: 'imported_1', protocol: 'custom', timestamp: importedAt });
        DataRepository.saveSession({ sessionId: 'live_1', protocol: 'custom' });

        const sessions = DataRepository.getAllSessions();
        expect(sessions.find((entry) => entry.id === 'imported_1')?.timestamp).toBe(importedAt);
        expect(sessions.find((entry) => entry.id === 'live_1')?.timestamp).toBeGreaterThan(importedAt);
    });

    /* Context: one-time repair of live rows written 100× too large */

    /**
     * The shell used to hand `saveSession` percentages while the repository expects
     * ratios, so live rows were stored as contrast/balance ×100 (2300 instead of 23).
     * Legacy `main` rows (55 / 30) are already percentages and must not move.
     */
    it('Should normalize inflated contrast and balance once when the store loads', () => {
        DataRepository.init();
        const uid = DataRepository.getActiveProfileId();

        const legacy = {
            id: 'legacy',
            userId: uid,
            timestamp: 1,
            protocol: 'occlusion',
            score: 7,
            total: 10,
            level: 2,
            contrast: 55,
            balance: 30,
            speed: 'adaptive',
            isAnaglyph: false,
            lazyEyeSide: 'left',
            isFlickerEnabled: false,
            isCrowdingEnabled: false,
            isPeripheralEnabled: false,
            isPermanentCrossEnabled: false,
            flankerDistanceCoeff: 2,
        };
        const inflated = { ...legacy, id: 'live', timestamp: 2, contrast: 2300, balance: 3000 };
        const inflatedRds = { id: 'live_rds', userId: uid, timestamp: 3, protocol: 'rds', balance: 4000 };

        localStorageMock.setItem('gabor_db_sessions', JSON.stringify([legacy, inflated, inflatedRds]));

        // The application calls `init` before it reads or writes anything.
        DataRepository.init();

        const repaired = JSON.parse(localStorageMock.getItem('gabor_db_sessions') as string);
        // Legacy row untouched, inflated live rows divided by 100 and rounded.
        expect(repaired[0]).toMatchObject({ contrast: 55, balance: 30 });
        expect(repaired[1]).toMatchObject({ contrast: 23, balance: 30 });
        expect(repaired[2]).toMatchObject({ balance: 40 });

        // Idempotent: a second load writes nothing and keeps the same values.
        DataRepository.init();
        expect(JSON.parse(localStorageMock.getItem('gabor_db_sessions') as string)).toEqual(repaired);
    });
});