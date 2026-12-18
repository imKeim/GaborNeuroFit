/**
 * @file useDashboard.ts
 * @description Interface state for the patient dashboard: profiles, sessions, chart
 * data and CSV interchange. Clinical formatting stays in the component; this module
 * owns repository access and refresh semantics.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { createRepositoryAdapter } from '../adapters/repository.adapter';
import type { PatientProfile } from '../ports/repository.port';
import type { SessionCore } from '../core/types/sessions';
import { buildChart, type ChartKind, type ChartModel } from '../core/dashboard/progress-series';
import { parseSessionsCsv, sessionsToCsv, type CsvImportError, type CsvVocabulary, type ImportedSession } from '../core/dashboard/session-csv';

export type ProfileResult = 'ok' | 'empty' | 'exists' | 'last';

/**
 * A parsed report that has not been written anywhere: the UI asks the clinician
 * before it hands these sessions to `applyImport`.
 */
export interface CsvPreview {
    readonly sessions: ImportedSession[];
    readonly error: CsvImportError | null;
}

export interface DashboardFacade {
    profiles: Ref<PatientProfile[]>;
    activeProfileId: Ref<string | null>;
    sessions: Ref<SessionCore[]>;
    ready: Ref<boolean>;
    init(defaultProfileName: string): void;
    refresh(): void;
    chart(kind: ChartKind): ComputedRef<ChartModel>;
    selectProfile(id: string): void;
    addProfile(name: string): ProfileResult;
    deleteProfile(): ProfileResult;
    clearHistory(): void;
    exportCsv(modeLabel: (protocol: string) => string): string;
    /** Parse only. Writes nothing, so the import can be refused after the fact. */
    previewCsv(text: string, vocabulary?: CsvVocabulary): CsvPreview;
    /** The single write path of an import; the repository UPSERTs by session id. */
    applyImport(sessions: readonly ImportedSession[]): { imported: number };
}

let facade: DashboardFacade | null = null;

export function useDashboard(): DashboardFacade {
    if (!facade) facade = createDashboard();
    return facade;
}

function createDashboard(): DashboardFacade {
    const repository = createRepositoryAdapter();

    const profiles = ref<PatientProfile[]>([]);
    const activeProfileId = ref<string | null>(null);
    const sessions = ref<SessionCore[]>([]);
    const ready = ref(false);

    let initialized = false;

    function refresh(): void {
        profiles.value = repository.getProfiles();
        activeProfileId.value = repository.getActiveProfileId();
        sessions.value = repository.getAllSessions();
    }

    function init(defaultProfileName: string): void {
        if (!initialized) {
            repository.init({ defaultPatientName: defaultProfileName });
            repository.migrateLegacyDatabase();
            initialized = true;
        }
        refresh();
        ready.value = true;
    }

    const charts = new Map<ChartKind, ComputedRef<ChartModel>>();

    function chart(kind: ChartKind): ComputedRef<ChartModel> {
        const existing = charts.get(kind);
        if (existing) return existing;
        const model = computed(() => buildChart(kind, sessions.value));
        charts.set(kind, model);
        return model;
    }

    function selectProfile(id: string): void {
        repository.setActiveProfileId(id);
        refresh();
    }

    function addProfile(name: string): ProfileResult {
        const trimmed = name.trim();
        if (!trimmed) return 'empty';
        if (profiles.value.some((profile) => profile.name.toLowerCase() === trimmed.toLowerCase())) return 'exists';

        const created = repository.createProfile(trimmed);
        if (!created) return 'empty';
        repository.setActiveProfileId(created.id);
        refresh();
        return 'ok';
    }

    function deleteProfile(): ProfileResult {
        if (profiles.value.length <= 1) return 'last';
        if (!activeProfileId.value) return 'last';
        repository.deleteProfile(activeProfileId.value);
        refresh();
        return 'ok';
    }

    function clearHistory(): void {
        repository.clearActiveUserHistory();
        refresh();
    }

    function exportCsv(modeLabel: (protocol: string) => string): string {
        return sessionsToCsv(sessions.value, { modeLabel });
    }

    function applyImport(sessions: readonly ImportedSession[]): { imported: number } {
        for (const session of sessions) {
            repository.saveSession({
                sessionId: session.sessionId,
                timestamp: session.timestamp,
                protocol: session.protocol === 'gabor' ? session.preset : session.protocol,
                score: session.score,
                total: session.total,
                level: session.level,
                contrast: session.contrast,
                speed: 'adaptive',
                isAnaglyph: true,
                balance: session.balance,
                lazyEyeSide: session.lazyEyeSide,
                isFlicker: session.isFlicker,
                isCrowding: session.isCrowding,
                isPeripheral: session.isPeripheral,
                isPermanentCross: session.isPermanentCross,
                flankerDistanceCoeff: session.flankerDistanceCoeff,
                targetX: session.targetX,
                targetY: session.targetY,
                startDistance: session.startDistance,
                outcome: session.outcome,
                rdsDotSize: session.rdsDotSize,
                rdsDensity: session.rdsDensity,
                rdsDisparity: session.rdsDisparity,
            });
        }
        refresh();
        // Every row of the batch was accepted: a repeated report UPSERTs the same ids
        // instead of cloning them, so the count is `main`'s `parsedSessions.length`.
        return { imported: sessions.length };
    }

    function previewCsv(text: string, vocabulary?: CsvVocabulary): CsvPreview {
        return parseSessionsCsv(text, vocabulary);
    }

    return {
        profiles,
        activeProfileId,
        sessions,
        ready,
        init,
        refresh,
        chart,
        selectProfile,
        addProfile,
        deleteProfile,
        clearHistory,
        exportCsv,
        previewCsv,
        applyImport,
    };
}
