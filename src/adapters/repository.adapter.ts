/**
 * @file repository.adapter.ts
 * @description Bridges the persistence contract to the existing relational
 * repository. The backend is injectable so the adapter can be tested without
 * touching browser storage.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { DataRepository } from '../store/repository';
import type { RepositoryPort, SessionPayload } from '../ports/repository.port';

/** Structural subset of the repository the adapter relies on. */
export interface RepositoryBackend {
    init(translations: Record<string, string>): void;
    migrateLegacyDatabase(): void;
    saveSession(payload: SessionPayload): void;
    getProfiles(): ReturnType<typeof DataRepository.getProfiles>;
    getActiveProfileId(): string | null;
    setActiveProfileId(id: string): void;
    createProfile(name: string): ReturnType<typeof DataRepository.createProfile>;
    deleteProfile(id: string): void;
    clearActiveUserHistory(): void;
    getGaborSessionsForActiveUser(): ReturnType<typeof DataRepository.getGaborSessionsForActiveUser>;
    getSynopSessionsForActiveUser(): ReturnType<typeof DataRepository.getSynopSessionsForActiveUser>;
    getRdsSessionsForActiveUser(): ReturnType<typeof DataRepository.getRdsSessionsForActiveUser>;
    getSessionsForActiveUser(): ReturnType<typeof DataRepository.getSessionsForActiveUser>;
}

export function createRepositoryAdapter(backend: RepositoryBackend = DataRepository): RepositoryPort {
    return {
        init: (translations) => backend.init(translations),
        migrateLegacyDatabase: () => backend.migrateLegacyDatabase(),
        saveSession: (payload) => backend.saveSession(payload),
        getProfiles: () => backend.getProfiles(),
        getActiveProfileId: () => backend.getActiveProfileId(),
        setActiveProfileId: (id) => backend.setActiveProfileId(id),
        createProfile: (name) => backend.createProfile(name),
        deleteProfile: (id) => backend.deleteProfile(id),
        clearActiveUserHistory: () => backend.clearActiveUserHistory(),
        getGaborSessions: () => backend.getGaborSessionsForActiveUser(),
        getSynopSessions: () => backend.getSynopSessionsForActiveUser(),
        getRdsSessions: () => backend.getRdsSessionsForActiveUser(),
        getAllSessions: () => backend.getSessionsForActiveUser(),
    };
}


