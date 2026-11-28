/**
 * @file repository.port.ts
 * @description Persistence contract for patient profiles and completed sessions.
 */

import type { EyeSide, FlashDurationMode, GaborPreset } from '../core/types/clinical';
import type { GaborSession, RdsSession, SessionCore, SynoptophoreSession } from '../core/types/sessions';

export interface PatientProfile {
    readonly id: string;
    readonly name: string;
    readonly createdAt: number;
}

/** Polymorphic write payload, mirroring the stored record shape. */
export interface SessionPayload {
    readonly sessionId: string;
    readonly protocol: GaborPreset | 'synoptophore' | 'rds';
    /** Original session time in ms; a CSV import supplies it, live play leaves it to the store. */
    readonly timestamp?: number;
    readonly score?: number;
    readonly total?: number;
    readonly level?: number;
    readonly contrast?: number;
    readonly speed?: FlashDurationMode | number | string;
    readonly isAnaglyph?: boolean;
    readonly balance?: number;
    readonly lazyEyeSide?: EyeSide;
    readonly isFlicker?: boolean;
    readonly isCrowding?: boolean;
    readonly isPeripheral?: boolean;
    readonly isPermanentCross?: boolean;
    readonly targetX?: number | null;
    readonly targetY?: number | null;
    readonly startDistance?: number | null;
    readonly outcome?: 'success' | 'slip' | null;
    readonly flankerDistanceCoeff?: number;
    readonly rdsDotSize?: number | null;
    readonly rdsDensity?: number | null;
    readonly rdsDisparity?: number | null;
}

export interface RepositoryPort {
    init(translations: Record<string, string>): void;
    migrateLegacyDatabase(): void;
    saveSession(payload: SessionPayload): void;
    getProfiles(): PatientProfile[];
    getActiveProfileId(): string | null;
    setActiveProfileId(id: string): void;
    createProfile(name: string): PatientProfile | null;
    deleteProfile(id: string): void;
    clearActiveUserHistory(): void;
    getGaborSessions(): GaborSession[];
    getSynopSessions(): SynoptophoreSession[];
    getRdsSessions(): RdsSession[];
    getAllSessions(): SessionCore[];
}

