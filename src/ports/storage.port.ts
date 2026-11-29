/**
 * @file storage.port.ts
 * @description Minimal key-value contract used by the settings repository.
 * The core never sees a concrete storage engine.
 */

export interface StoragePort {
    get(key: string): string | null;
    set(key: string, value: string): void;
    remove(key: string): void;
}
