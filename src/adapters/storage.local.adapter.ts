/**
 * @file storage.local.adapter.ts
 * @description Browser storage adapter. Fails soft: private mode or a quota error
 * must never crash a therapy session.
 */

import type { StoragePort } from '../ports/storage.port';

export function createLocalStorageAdapter(): StoragePort {
    return {
        get(key: string): string | null {
            try {
                return globalThis.localStorage.getItem(key);
            } catch {
                return null;
            }
        },
        set(key: string, value: string): void {
            try {
                globalThis.localStorage.setItem(key, value);
            } catch {
                /* storage unavailable: keep the session running */
            }
        },
        remove(key: string): void {
            try {
                globalThis.localStorage.removeItem(key);
            } catch {
                /* storage unavailable */
            }
        },
    };
}

/** In-memory adapter for tests and for environments without persistent storage. */
export function createMemoryStorageAdapter(seed: Record<string, string> = {}): StoragePort {
    const data = new Map<string, string>(Object.entries(seed));
    return {
        get: (key) => data.get(key) ?? null,
        set: (key, value) => {
            data.set(key, value);
        },
        remove: (key) => {
            data.delete(key);
        },
    };
}
