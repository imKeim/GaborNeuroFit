/**
 * @file states.mjs
 * @description Registry of the application states captured by the legacy-skin
 * parity harness. Every entry is a deterministic recipe: which viewport to use,
 * what to click, how much suspended clock time to advance, and what should be
 * on screen afterwards.
 *
 * Rules of the registry:
 * - Steps never touch text or styling directly; they only drive the app the way
 *   a user would, so the DOM stays the single source of truth.
 * - Every selector is a requirement: if it is missing, capture.mjs records
 *   `{ state, error: 'selector not found' }` instead of failing the run. That is
 *   how the same registry works against a shell that has not been restored yet.
 * - Time is frozen once the page has booted (see capture.mjs), so transient FSM
 *   states such as `stimulus` can be screenshotted at all. `advance` moves the
 *   frozen clock; `wait` waits for real time (layout, dialogs, i18n fetches).
 */

export const DEFAULT_VIEWPORT = { width: 1280, height: 900 };
export const MOBILE_PORTRAIT = { width: 390, height: 844 };
export const MOBILE_LANDSCAPE = { width: 844, height: 390 };

/** @description Fixed epoch used by the fixture so screenshots never drift. */
const FIXTURE_EPOCH = 1760000000000;

/** @description Deterministic patient profile for the dashboard screens. */
export const FIXTURE_PROFILE = {
    id: 'usr_parity_fixture',
    name: 'Тестовый пациент',
    createdAt: FIXTURE_EPOCH,
};

/**
 * @description Deterministic Gabor history: three finished sessions one hour apart.
 * Field names mirror the persisted GaborSession schema of the legacy build.
 */
const fixtureSession = (index, hourOffset, level, contrast, score) => ({
    id: `sess_parity_fixture_${index}`,
    userId: FIXTURE_PROFILE.id,
    timestamp: FIXTURE_EPOCH + hourOffset * 3600000,
    protocol: 'occlusion',
    score,
    total: 10,
    level,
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

export const FIXTURE_SESSIONS = [
    fixtureSession(1, 1, 1, 55, 6),
    fixtureSession(2, 2, 2, 45, 8),
    fixtureSession(3, 3, 3, 35, 9),
];

/** @description Session limit used by the `completed` state (one flash per trial). */
export const FIXTURE_SESSION_LIMIT = 40;

/**
 * @description localStorage fixture written before the app boots.
 * Both storage generations are seeded: the legacy scalar keys are the reference
 * build's source of truth, `gnf.settings.v2` is the versioned object the current
 * shell reads. Keeping them in sync means one registry drives both builds.
 */
export const FIXTURE_STORAGE = {
    // System / language / modality (legacy keys)
    gabor_lang: 'ru',
    gabor_app_mode: 'gabor',
    gabor_preset_mode: 'occlusion',
    gabor_last_gabor_preset: 'occlusion',
    gabor_muted: 'true',
    gabor_start_level: '1',
    gabor_timer_limit: '0',

    // Patient database (unchanged between builds)
    gabor_db_profiles: JSON.stringify([FIXTURE_PROFILE]),
    gabor_db_active_uid: FIXTURE_PROFILE.id,
    gabor_db_sessions: JSON.stringify(FIXTURE_SESSIONS),

    // Versioned settings object of the current shell
    'gnf.settings.v2': JSON.stringify({
        version: 2,
        system: { mode: 'gabor', lang: 'ru', muted: true, monoAudio: false },
        gabor: { timerLimitMinutes: 0 },
    }),
};

/**
 * @description State registry. Order defines the capture order and the order in
 * which diff.mjs reports states.
 */
export const STATES = [
    {
        name: 'idle',
        description: 'Gabor module at rest, curtain up, start button armed',
        steps: [],
    },
    {
        name: 'stimulus',
        description: 'Gabor flash on screen (STIMULUS_ACTIVE), clock frozen mid-flash',
        steps: [
            { click: '#btn-start' },
            { advance: 190 }, // 180 ms pre-cue + 10 ms of visible stimulus
        ],
    },
    {
        name: 'awaiting',
        description: 'Flash finished, waiting for the left/right answer',
        steps: [
            { click: '#btn-start' },
            { advance: 430 }, // pre-cue + flash duration + margin
            { advance: 1400 }, // let the onboarding hint retire
        ],
    },
    {
        name: 'paused',
        description: 'Global pause watermark over a dimmed workspace',
        steps: [
            { click: '#btn-pause' },
            { advance: 2200 }, // let the pause hint retire
        ],
    },
    {
        name: 'completed',
        description: 'Daily session limit reached: victory state after the award alert',
        storage: {
            // Legacy keys drive the `main` reference build.
            gabor_limit: String(FIXTURE_SESSION_LIMIT),
            gabor_autonext: 'false',
            // The versioned object drives the current shell: it reads this key and
            // ignores the legacy scalars once it exists.
            'gnf.settings.v2': JSON.stringify({
                version: 2,
                system: { mode: 'gabor', lang: 'ru', muted: true, monoAudio: false },
                gabor: { sessionLimit: FIXTURE_SESSION_LIMIT, autoAdvance: false, timerLimitMinutes: 0 },
            }),
        },
        steps: [
            {
                script: async (page, click) => {
                    for (let trial = 0; trial < FIXTURE_SESSION_LIMIT; trial++) {
                        await click(page, '#btn-start');
                        await page.clock.runFor(430);
                        await click(page, trial % 2 === 0 ? '#btn-left' : '#btn-right');
                        await page.clock.runFor(400); // feedback fades, back to IDLE
                    }
                    await page.clock.runFor(2000); // silver award + completion alert
                },
            },
            {
                // Both legacy dialogs are permanent nodes in the portal now, so the
                // award alert is closed only while it is actually open; clicking the
                // hidden button would be a no-op and hide that the state is wrong.
                script: async (page, click) => {
                    const open = await page.locator('#custom-alert-modal.modal-open').count();
                    if (open > 0) await click(page, '#btn-close-custom-alert');
                },
            },
            { advance: 100 },
        ],
    },
    {
        name: 'settings-gabor',
        description: 'Settings drawer, Gabor tab (default)',
        steps: [
            { click: '#btn-settings' },
            { wait: 250 },
        ],
    },
    {
        name: 'settings-synop',
        description: 'Settings drawer, Synoptophore tab',
        steps: [
            { click: '#btn-settings' },
            { wait: 150 },
            { click: '#settings-tab-synop' },
            { wait: 250 },
        ],
    },
    {
        name: 'settings-rds',
        description: 'Settings drawer, Stereogram tab',
        steps: [
            { click: '#btn-settings' },
            { wait: 150 },
            { click: '#settings-tab-rds' },
            { wait: 250 },
        ],
    },
    {
        name: 'settings-bottom',
        description: 'Settings drawer scrolled to the last row (binocular 3D setup)',
        steps: [
            { click: '#btn-settings' },
            { wait: 150 },
            { scroll: { selector: '.modal-scroll-body', position: 'bottom' } },
            { wait: 100 },
        ],
    },
    {
        name: 'calibration',
        description: 'L/R alignment test over a cleared backdrop',
        // The fusion test only unlocks inside an anaglyph preset, so this state
        // boots in the 3D Balance preset instead of the default monochrome one.
        // The legacy scalars drive `main`; the versioned object has to carry the
        // same preset and its dependent fields, or the restored shell boots the
        // default occlusion tree and the sheet is shot with 3D disabled (R27).
        storage: {
            gabor_preset_mode: 'binocular',
            gabor_last_gabor_preset: 'binocular',
            'gnf.settings.v2': JSON.stringify({
                version: 2,
                system: { mode: 'gabor', lang: 'ru', muted: true, monoAudio: false },
                hardware: { anaglyph: true },
                gabor: {
                    preset: 'binocular',
                    timerLimitMinutes: 0,
                    stageAdvance: true,
                    flashDuration: 'adaptive',
                    peripheral: false,
                    static: false,
                    flicker: false,
                    fusionLock: true,
                    dynamicLevelDrift: false,
                    densityVariance: false,
                    shapeVariance: false,
                    crowding: {
                        enabled: true,
                        mode: 'vertical',
                        flankerDistance: 2,
                        orthogonal: false,
                        dynamic: false,
                    },
                },
            }),
        },
        steps: [
            { click: '#btn-settings' },
            { wait: 150 },
            { click: '#btn-fusion-test' },
            { advance: 100 }, // the toggle is applied on a 10 ms timer
            { wait: 150 },
        ],
    },
    {
        name: 'stats',
        description: 'Patient dashboard with the progress chart and session lists',
        steps: [
            { click: '#btn-stats' },
            { wait: 350 },
        ],
    },
    {
        name: 'info',
        description: 'Clinical handbook modal',
        steps: [
            { click: '#btn-info' },
            { wait: 250 },
        ],
    },
    {
        name: 'alert',
        description: 'Alert dialog opened by submitting an empty profile name',
        steps: [
            { click: '#btn-stats' },
            { wait: 250 },
            { click: '#btn-add-profile' },
            { wait: 150 },
        ],
    },
    {
        name: 'confirm',
        description: 'Confirmation dialog opened by the destructive history purge',
        steps: [
            { click: '#btn-stats' },
            { wait: 250 },
            { click: '#btn-clear-history' },
            { wait: 150 },
        ],
    },
    {
        name: 'mobile-portrait',
        description: 'Phone, portrait 390x844, idle',
        viewport: MOBILE_PORTRAIT,
        // A phone reports a coarse pointer: the shield media query keys off it, and
        // desktop-only rules (`hover: hover`) must not dress the phone reference.
        hasTouch: true,
        steps: [],
    },
    {
        name: 'mobile-landscape',
        description: 'Phone, landscape 844x390: rotation blocker must cover the app',
        viewport: MOBILE_LANDSCAPE,
        hasTouch: true,
        steps: [],
    },
];

/** @description Lookup helper used by capture.mjs. */
export function findState(name) {
    return STATES.find((state) => state.name === name) ?? null;
}
