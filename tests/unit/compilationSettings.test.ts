
import 'fake-indexeddb/auto';

import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    runContextOSPipeline,
    type PipelineOptions,
} from '../../core/compiler/pipelineOrchestrator';

import {
    computeContentHash,
} from '../../core/integrity/contentHash';

import {
    generateTransferPackage,
    importConversationIntoSession,
} from '../../core/session-state/sessionTeleportation';

import {
    createSession,
    getSession,
    sessionDb,
} from '../../core/storage/sessionStore';

import {
    countLocalTokens,
} from '../../core/tokenization/tokenManager';

import {
    DEFAULT_COMPILATION_DEFAULTS,
} from '../../schemas/extension';

import type {
    CRPSectionId,
} from '../../types/compiler';

import type {
    PartialExtensionSettings,
    ResolvedExtensionSettings,
} from '../../types/extension';

import {
    buildPipelineOptions,
    buildTransferOptions,
    loadCompilationSettings,
    resolveCompilationSettings,
} from '../../utils/compilationSettings';

import * as messaging from '../../utils/messaging';

import {
    DEFAULT_SETTINGS,
    loadSettings,
    saveSettings,
} from '../../utils/storage';

import {
    VALID_CUSTOM_SETTINGS,
    CORRUPTED_SETTINGS_RECORD,
} from '../fixtures/settingsFixture';

const SAVED_PREFERENCES = {
    outputFormat: 'plain-text',

    defaultCompilationMode:
        'focused-continuity',

    destinationLimitTokens: 32_000,

    reservedOutputTokens: 2_000,

    overheadAllowanceTokens: 500,

    redactSecrets: true,

    excludeBehavioralContext: true,

    theme: 'system',
} satisfies PartialExtensionSettings;

const SETTINGS: ResolvedExtensionSettings = {
    ...DEFAULT_SETTINGS,
    ...SAVED_PREFERENCES,
};

const SYNTHETIC_PASSWORD = 'demo12345';

const TITLE_SECRET =
    ['sk', 'fixture'.repeat(4)].join('-');

const NEXT_REQUEST =
    'Continue implementing the authentication middleware.';

const TRANSCRIPT = [
    'User: We will use React and PostgreSQL.',

    'Assistant: React and PostgreSQL are selected.',

    `User: DB_PASSWORD="${SYNTHETIC_PASSWORD}"`,

    'Assistant: Keep database credentials private.',

    'User: Continue with authentication.',
].join('\n');

const LOAD_FAILURE_MESSAGE =
    'Unable to load ContextOS settings. Check Settings and try again.';

const VALIDATION_FAILURE_MESSAGE =
    'ContextOS compilation settings failed validation.';

/**
 * Build a real logical session using the
 * production capture and normalization
 * pipeline.
 */
async function createTransferFixture() {
    const original = await createSession(
        `Configuration Test ${TITLE_SECRET}`,
    );

    const pipeline =
        await runContextOSPipeline(
            {
                rawContent: TRANSCRIPT,
                conversationId:
                    'configuration-transfer-source',
            },
            {
                redactSecrets: true,
            },
        );

    const session =
        await importConversationIntoSession(
            original.sessionId,
            pipeline.cir,
        );

    return {
        session,
        baseVersion: original.version,
    };
}

describe(
    'Shared Compilation Settings',
    () => {
        describe(
            'Settings normalization',
            () => {
                it('normalizes legacy settings without changing existing preferences', () => {
                    const original = {
                        ...VALID_CUSTOM_SETTINGS,
                    };

                    const normalized =
                        resolveCompilationSettings(
                            original,
                        );

                    expect(normalized).toEqual({
                        ...DEFAULT_COMPILATION_DEFAULTS,
                        ...original,
                    });

                    expect(normalized).not.toBe(
                        original,
                    );

                    expect(original).toEqual(
                        VALID_CUSTOM_SETTINGS,
                    );

                    expect(
                        normalized.updatedAt,
                    ).toBe(
                        original.updatedAt,
                    );
                });

                it('rejects corrupted settings and impossible resolved budgets', () => {
                    const invalidSettings: unknown[] = [
                        null,

                        undefined,

                        CORRUPTED_SETTINGS_RECORD,

                        {
                            ...DEFAULT_SETTINGS,
                            outputFormat: 'xml',
                        },

                        {
                            ...DEFAULT_SETTINGS,
                            destinationLimitTokens: -1,
                        },

                        {
                            ...DEFAULT_SETTINGS,
                            redactSecrets: null,
                        },

                        {
                            ...DEFAULT_SETTINGS,
                            theme: 'unsupported',
                        },

                        {
                            ...DEFAULT_SETTINGS,
                            destinationLimitTokens: 100,
                            reservedOutputTokens: 90,
                            overheadAllowanceTokens: 10,
                        },
                    ];

                    for (const invalid of invalidSettings) {
                        expect(() =>
                            resolveCompilationSettings(
                                invalid,
                            ),
                        ).toThrow(
                            VALIDATION_FAILURE_MESSAGE,
                        );
                    }
                });
            },
        );

        describe(
            'Configuration mapping and precedence',
            () => {
                it('maps every supported saved compilation setting into pipeline options', () => {
                    const options =
                        buildPipelineOptions(
                            SETTINGS,
                        );

                    expect(options).toEqual({
                        mode: 'focused-continuity',

                        format: 'plain-text',
                        includeEvidenceMarkers: true,

                        redactSecrets: true,

                        excludeBehavioralContext: true,

                        destinationLimitTokens: 32_000,

                        reservedOutputTokens: 2_000,

                        overheadAllowanceTokens: 500,

                        nextUserRequest: undefined,

                        customSections: undefined,
                    });

                    // UI-only preferences must not
                    // become compiler options.
                    expect(options).not.toHaveProperty(
                        'theme',
                    );

                    expect(options).not.toHaveProperty(
                        'confirmBeforeOverwrite',
                    );

                    expect(options).not.toHaveProperty(
                        'strictPrivacyMode',
                    );
                });

                it('prioritizes explicit operation overrides without modifying saved settings', () => {
                    const settingsBefore = {
                        ...SETTINGS,
                    };

                    const overrides: PipelineOptions = {
                        mode: 'raw',

                        format: 'markdown',

                        redactSecrets: false,

                        excludeBehavioralContext: false,

                        destinationLimitTokens: 1_000,

                        reservedOutputTokens: 0,

                        overheadAllowanceTokens: 0,

                        nextUserRequest: NEXT_REQUEST,
                    };

                    const overridesBefore = {
                        ...overrides,
                    };

                    const options =
                        buildPipelineOptions(
                            SETTINGS,
                            overrides,
                        );

                    expect(options).toMatchObject(
                        overrides,
                    );

                    expect(SETTINGS).toEqual(
                        settingsBefore,
                    );

                    expect(overrides).toEqual(
                        overridesBefore,
                    );
                });

                it('preserves persisted settings when operation overrides are undefined', () => {
                    const options =
                        buildPipelineOptions(
                            SETTINGS,
                            {
                                mode: undefined,

                                format: undefined,

                                redactSecrets: undefined,

                                excludeBehavioralContext:
                                    undefined,

                                destinationLimitTokens:
                                    undefined,

                                reservedOutputTokens:
                                    undefined,

                                overheadAllowanceTokens:
                                    undefined,
                            },
                        );

                    expect(options).toEqual(
                        buildPipelineOptions(
                            SETTINGS,
                        ),
                    );
                });

                it('supports custom compilation with a detached section selection', () => {
                    const selectedSections:
                        CRPSectionId[] = [
                            'A',
                            'L',
                            'N',
                        ];

                    const options =
                        buildPipelineOptions(
                            SETTINGS,
                            {
                                mode: 'custom',

                                customSections:
                                    selectedSections,
                            },
                        );

                    expect(options.mode).toBe(
                        'custom',
                    );

                    expect(
                        options.customSections,
                    ).toEqual([
                        'A',
                        'L',
                        'N',
                    ]);

                    expect(
                        options.customSections,
                    ).not.toBe(
                        selectedSections,
                    );

                    selectedSections.push('G');

                    expect(
                        options.customSections,
                    ).toEqual([
                        'A',
                        'L',
                        'N',
                    ]);
                });

                it('rejects custom compilation without an explicit non-empty section selection', () => {
                    expect(() =>
                        buildPipelineOptions(
                            SETTINGS,
                            {
                                mode: 'custom',
                            },
                        ),
                    ).toThrow(
                        'Custom compilation requires at least one selected CRP section.',
                    );

                    expect(() =>
                        buildPipelineOptions(
                            SETTINGS,
                            {
                                mode: 'custom',
                                customSections: [],
                            },
                        ),
                    ).toThrow(
                        'Custom compilation requires at least one selected CRP section.',
                    );
                });

                it('does not apply custom section overrides to ordinary compilation modes', () => {
                    const options =
                        buildPipelineOptions(
                            SETTINGS,
                            {
                                mode: 'raw',

                                customSections: ['A'],
                            },
                        );

                    expect(options.mode).toBe(
                        'raw',
                    );

                    expect(
                        options.customSections,
                    ).toBeUndefined();
                });

                it('rejects invalid operation-level budgets in both compilation and transfer options', () => {
                    const invalidOverrides:
                        PipelineOptions[] = [
                            {
                                destinationLimitTokens: 0,
                            },

                            {
                                reservedOutputTokens: -1,
                            },

                            {
                                overheadAllowanceTokens: 1.5,
                            },

                            {
                                destinationLimitTokens:
                                    Number.NaN,
                            },

                            {
                                destinationLimitTokens:
                                    Number.POSITIVE_INFINITY,
                            },

                            {
                                destinationLimitTokens:
                                    Number.MAX_SAFE_INTEGER + 1,
                            },

                            {
                                destinationLimitTokens: 2_500,
                            },

                            {
                                destinationLimitTokens: 1_000,

                                reservedOutputTokens: 900,

                                overheadAllowanceTokens: 100,
                            },
                        ];

                    for (const invalid of invalidOverrides) {
                        expect(() =>
                            buildPipelineOptions(
                                SETTINGS,
                                invalid,
                            ),
                        ).toThrow(
                            VALIDATION_FAILURE_MESSAGE,
                        );

                        expect(() =>
                            buildTransferOptions(
                                SETTINGS,
                                invalid,
                            ),
                        ).toThrow(
                            VALIDATION_FAILURE_MESSAGE,
                        );
                    }
                });

                it('keeps shared pipeline and transfer settings consistent without leaking compilation mode into transfers', () => {
                    const overrides = {
                        format: 'markdown',

                        redactSecrets: false,

                        excludeBehavioralContext: false,

                        destinationLimitTokens: 8_000,

                        reservedOutputTokens: 0,

                        overheadAllowanceTokens: 0,

                        nextUserRequest: NEXT_REQUEST,
                    } satisfies PipelineOptions;

                    const pipeline =
                        buildPipelineOptions(
                            SETTINGS,
                            overrides,
                        );

                    const transfer =
                        buildTransferOptions(
                            SETTINGS,
                            overrides,
                        );

                    expect(transfer).toEqual({ ...overrides, includeEvidenceMarkers: SETTINGS.includeEvidenceMarkers });

                    expect(pipeline).toMatchObject(
                        transfer,
                    );

                    expect(transfer).not.toHaveProperty(
                        'mode',
                    );

                    expect(transfer).not.toHaveProperty(
                        'customSections',
                    );
                });
            },
        );

        describe(
            'Runtime settings loading',
            () => {
                it('loads and normalizes settings through the typed runtime interface', async () => {
                    const runtimeSpy =
                        vi.spyOn(
                            messaging,
                            'sendRuntimeMessage',
                        ).mockResolvedValueOnce({
                            ok: true,

                            type: 'SETTINGS',

                            data: VALID_CUSTOM_SETTINGS,
                        });

                    const settings =
                        await loadCompilationSettings();

                    expect(runtimeSpy)
                        .toHaveBeenCalledTimes(1);

                    expect(runtimeSpy)
                        .toHaveBeenCalledWith({
                            type: 'GET_SETTINGS',
                        });

                    expect(settings).toEqual({
                        ...DEFAULT_COMPILATION_DEFAULTS,
                        ...VALID_CUSTOM_SETTINGS,
                    });
                });

                it('fails closed when the runtime returns a settings error', async () => {
                    vi.spyOn(
                        messaging,
                        'sendRuntimeMessage',
                    ).mockResolvedValueOnce({
                        ok: false,

                        error: {
                            code: 'STORAGE_ERROR',

                            message:
                                'synthetic-private-storage-detail',
                        },
                    });

                    await expect(
                        loadCompilationSettings(),
                    ).rejects.toThrow(
                        LOAD_FAILURE_MESSAGE,
                    );
                });

                it('rejects an unexpected runtime response type', async () => {
                    vi.spyOn(
                        messaging,
                        'sendRuntimeMessage',
                    ).mockResolvedValueOnce({
                        ok: true,

                        type: 'STATUS',

                        data: {
                            extensionName: 'ContextOS',

                            version: '0.1.0',

                            manifestVersion: 3,

                            storageBackend:
                                'chrome.storage.local',

                            offlineReady: true,

                            capturePipelineReady: true,
                        },
                    });

                    await expect(
                        loadCompilationSettings(),
                    ).rejects.toThrow(
                        LOAD_FAILURE_MESSAGE,
                    );
                });

                it('sanitizes unexpected runtime transport exceptions', async () => {
                    vi.spyOn(
                        messaging,
                        'sendRuntimeMessage',
                    ).mockRejectedValueOnce(
                        new Error(
                            'synthetic-private-transport-detail',
                        ),
                    );

                    await expect(
                        loadCompilationSettings(),
                    ).rejects.toThrow(
                        LOAD_FAILURE_MESSAGE,
                    );
                });

                it('rejects malformed settings returned in a successful response', async () => {
                    vi.spyOn(
                        messaging,
                        'sendRuntimeMessage',
                    ).mockResolvedValueOnce({
                        ok: true,

                        type: 'SETTINGS',

                        data: {
                            ...DEFAULT_SETTINGS,

                            destinationLimitTokens: -1,
                        },
                    });

                    await expect(
                        loadCompilationSettings(),
                    ).rejects.toThrow(
                        LOAD_FAILURE_MESSAGE,
                    );
                });
            },
        );

        describe(
            'Production pipeline configuration',
            () => {
                it.each([
                    'markdown',
                    'plain-text',
                ] as const)(
                    'applies persisted %s format, privacy and budget settings before finalization',
                    async (format) => {
                        await saveSettings({
                            ...SAVED_PREFERENCES,
                            outputFormat: format,
                        });

                        const settings =
                            await loadSettings();

                        const options =
                            buildPipelineOptions(
                                settings,
                                {
                                    nextUserRequest:
                                        NEXT_REQUEST,
                                },
                            );

                        const result =
                            await runContextOSPipeline(
                                {
                                    rawContent: TRANSCRIPT,
                                },
                                options,
                            );

                        expect(
                            result.compiled.format,
                        ).toBe(format);

                        expect(
                            result.compiled.mode,
                        ).toBe(
                            'focused-continuity',
                        );

                        const expectedHeader =
                            format === 'markdown'
                                ? '## [A] Initialization Instructions'
                                : '=== [A] Initialization Instructions ===';

                        expect(
                            result.finalPrompt,
                        ).toContain(
                            expectedHeader,
                        );

                        expect(
                            result.finalPrompt,
                        ).toContain(
                            NEXT_REQUEST,
                        );

                        expect(
                            result.finalPrompt,
                        ).not.toContain(
                            SYNTHETIC_PASSWORD,
                        );

                        expect(
                            result.redaction?.findings.length,
                        ).toBeGreaterThan(0);

                        expect(
                            result.compiled.includedSections,
                        ).not.toContain('D');

                        expect(
                            result.compiled.includedSections,
                        ).not.toContain('E');

                        expect(
                            result.tokenReport,
                        ).toMatchObject({
                            destinationLimitTokens: 32_000,

                            reservedOutputTokens: 2_000,

                            overheadAllowanceTokens: 500,

                            availablePromptBudgetTokens:
                                29_500,
                        });

                        expect(
                            result.compiled.availablePromptBudgetTokens,
                        ).toBe(29_500);

                        expect(
                            result.compiled.characterCount,
                        ).toBe(
                            result.finalPrompt.length,
                        );

                        expect(
                            result.compiled.estimatedTokenCount,
                        ).toBe(
                            countLocalTokens(
                                result.finalPrompt,
                            ),
                        );

                        expect(
                            result.tokenReport.estimatedTokenCount,
                        ).toBe(
                            result.compiled.estimatedTokenCount,
                        );

                        expect(
                            result.compiled.contentIntegrityHash,
                        ).toBe(
                            await computeContentHash(
                                result.finalPrompt,
                            ),
                        );

                        expect(
                            result.compiled.prompt,
                        ).toBe(
                            result.finalPrompt,
                        );

                        // The original source remains
                        // available for local inspection.
                        expect(
                            result.cir.rawSource,
                        ).toContain(
                            SYNTHETIC_PASSWORD,
                        );
                    },
                );

                it('applies a saved raw compilation mode to the production compiler', async () => {
                    const settings =
                        await saveSettings({
                            defaultCompilationMode: 'raw',

                            outputFormat: 'plain-text',
                        });

                    const result =
                        await runContextOSPipeline(
                            {
                                rawContent: TRANSCRIPT,
                            },

                            buildPipelineOptions(
                                settings,
                            ),
                        );

                    expect(
                        result.compiled.mode,
                    ).toBe('raw');

                    expect(
                        result.compiled.includedSections,
                    ).toEqual([
                        'A',
                        'B',
                        'L',
                        'N',
                    ]);

                    expect(
                        result.compiled.includedMessageIds,
                    ).toEqual(
                        result.cir.messages.map(
                            (message) => message.id,
                        ),
                    );

                    expect(
                        result.compiled.omittedMessageIds,
                    ).toHaveLength(0);

                    expect(
                        result.finalPrompt,
                    ).toContain(
                        '=== [L] Original Conversation Transcript ===',
                    );
                });

                it('forwards custom sections and the next request to the real compiler', async () => {
                    const result =
                        await runContextOSPipeline(
                            {
                                rawContent: TRANSCRIPT,
                            },

                            buildPipelineOptions(
                                SETTINGS,
                                {
                                    mode: 'custom',

                                    format: 'markdown',

                                    customSections: [
                                        'A',
                                        'L',
                                        'N',
                                    ],

                                    nextUserRequest:
                                        NEXT_REQUEST,
                                },
                            ),
                        );

                    expect(
                        result.compiled.mode,
                    ).toBe('custom');

                    expect(
                        result.compiled.includedSections,
                    ).toEqual([
                        'A',
                        'L',
                        'N',
                    ]);

                    expect(
                        result.compiled.omittedSections,
                    ).toContain('G');

                    expect(
                        result.finalPrompt,
                    ).toContain(
                        NEXT_REQUEST,
                    );

                    expect(
                        result.finalPrompt,
                    ).not.toContain(
                        SYNTHETIC_PASSWORD,
                    );

                    expect(
                        result.compiled.contentIntegrityHash,
                    ).toBe(
                        await computeContentHash(
                            result.finalPrompt,
                        ),
                    );
                });

                it('honors an explicit unredacted operation override without modifying saved privacy preferences', async () => {
                    const settings =
                        await saveSettings({
                            redactSecrets: true,
                        });

                    const result =
                        await runContextOSPipeline(
                            {
                                rawContent: TRANSCRIPT,
                            },

                            buildPipelineOptions(
                                settings,
                                {
                                    mode: 'raw',

                                    redactSecrets: false,
                                },
                            ),
                        );

                    expect(
                        result.redaction,
                    ).toBeNull();

                    expect(
                        result.finalPrompt,
                    ).toContain(
                        SYNTHETIC_PASSWORD,
                    );

                    expect(
                        result.compiled.contentIntegrityHash,
                    ).toBe(
                        await computeContentHash(
                            result.finalPrompt,
                        ),
                    );

                    expect(
                        await loadSettings(),
                    ).toEqual(settings);

                    expect(
                        settings.redactSecrets,
                    ).toBe(true);
                });
            },
        );

        describe(
            'Production session transfer configuration',
            () => {
                beforeEach(async () => {
                    await sessionDb.sessions.clear();
                });

                it.each([
                    'full-session',
                    'incremental-delta',
                    'checkpoint',
                ] as const)(
                    'applies shared configuration and preserves final output integrity for %s',
                    async (mode) => {
                        const fixture =
                            await createTransferFixture();

                        const sessionSnapshot =
                            JSON.stringify(
                                fixture.session,
                            );

                        const settings =
                            await saveSettings(
                                SAVED_PREFERENCES,
                            );

                        const transfer =
                            await generateTransferPackage(
                                fixture.session,

                                mode,

                                mode === 'incremental-delta'
                                    ? fixture.baseVersion
                                    : undefined,

                                buildTransferOptions(
                                    settings,
                                    {
                                        nextUserRequest:
                                            NEXT_REQUEST,
                                    },
                                ),
                            );

                        expect(
                            transfer.recommendedFallback,
                        ).toBeNull();

                        expect(
                            transfer.mode,
                        ).toBe(mode);

                        expect(
                            transfer.prompt,
                        ).toContain(
                            '=== [A] Initialization Instructions ===',
                        );

                        expect(
                            transfer.prompt,
                        ).toContain(
                            '=== [N] Next User Request ===',
                        );

                        expect(
                            transfer.prompt,
                        ).toContain(
                            NEXT_REQUEST,
                        );

                        expect(
                            transfer.prompt,
                        ).not.toContain(
                            TITLE_SECRET,
                        );

                        expect(
                            transfer.prompt,
                        ).not.toContain(
                            SYNTHETIC_PASSWORD,
                        );

                        const compilation =
                            transfer.compilation;

                        if (!compilation) {
                            throw new Error(
                                'Expected transfer compilation metadata.',
                            );
                        }

                        expect(
                            compilation.privacyApplied,
                        ).toBe(true);

                        expect(
                            compilation.redactionCount,
                        ).toBeGreaterThan(0);

                        expect(
                            compilation.includedSections,
                        ).not.toContain('D');

                        expect(
                            compilation.includedSections,
                        ).not.toContain('E');

                        expect(
                            compilation.availablePromptBudgetTokens,
                        ).toBe(29_500);

                        expect(
                            compilation.tokenReport,
                        ).toMatchObject({
                            destinationLimitTokens: 32_000,

                            reservedOutputTokens: 2_000,

                            overheadAllowanceTokens: 500,

                            availablePromptBudgetTokens:
                                29_500,
                        });

                        expect(
                            compilation.characterCount,
                        ).toBe(
                            transfer.prompt.length,
                        );

                        expect(
                            compilation.tokenEstimate,
                        ).toBe(
                            countLocalTokens(
                                transfer.prompt,
                            ),
                        );

                        expect(
                            compilation.contentIntegrityHash,
                        ).toBe(
                            await computeContentHash(
                                transfer.prompt,
                            ),
                        );

                        if (mode === 'checkpoint') {
                            expect(
                                compilation.includedSections,
                            ).not.toContain('L');

                            expect(
                                compilation.includedMessageIds,
                            ).toHaveLength(0);
                        } else {
                            expect(
                                compilation.includedSections,
                            ).toContain('L');

                            expect(
                                compilation.includedMessageIds,
                            ).toEqual(
                                fixture.session.messages.map(
                                    (message) => message.id,
                                ),
                            );
                        }

                        if (
                            mode === 'incremental-delta'
                        ) {
                            expect(
                                transfer.delta,
                            ).not.toBeNull();

                            expect(
                                transfer.requiredBaseVersion,
                            ).toBe(
                                fixture.baseVersion,
                            );
                        } else {
                            expect(
                                transfer.delta,
                            ).toBeNull();
                        }

                        // Generating a transfer must
                        // not mutate the local session.
                        expect(
                            JSON.stringify(
                                fixture.session,
                            ),
                        ).toBe(
                            sessionSnapshot,
                        );

                        expect(
                            await getSession(
                                fixture.session.sessionId,
                            ),
                        ).toEqual(
                            fixture.session,
                        );
                    },
                );

                it('preserves incompatible delta protection when application settings and operation overrides are supplied', async () => {
                    const fixture =
                        await createTransferFixture();

                    const transfer =
                        await generateTransferPackage(
                            fixture.session,

                            'incremental-delta',

                            fixture.session.version + 100,

                            buildTransferOptions(
                                SETTINGS,
                                {
                                    format: 'plain-text',

                                    redactSecrets: false,

                                    nextUserRequest:
                                        NEXT_REQUEST,
                                },
                            ),
                        );

                    expect(
                        transfer.recommendedFallback,
                    ).toBe(
                        'full-session',
                    );

                    expect(
                        transfer.prompt,
                    ).toBe('');

                    expect(
                        transfer.delta,
                    ).toBeNull();

                    expect(
                        transfer.compilation,
                    ).toBeUndefined();
                });
            },
        );
    },
);
