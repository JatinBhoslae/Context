
import type {
    PipelineOptions,
} from '../core/compiler/pipelineOrchestrator';

import type {
    GenerateTransferOptions,
} from '../core/session-state/sessionTeleportation';

import {
    ResolvedExtensionSettingsSchema,
} from '../schemas/extension';

import type {
    ExtensionSettings,
    ResolvedExtensionSettings,
} from '../types/extension';

import {
    sendRuntimeMessage,
} from './messaging';

/**
 * Normalize and validate application settings.
 *
 * Older version 1 records are supported.
 * Missing fields receive the configured
 * application defaults.
 *
 * Invalid settings are rejected rather
 * than silently substituted.
 */
export function resolveCompilationSettings(
    settings: unknown,
): ResolvedExtensionSettings {
    const parsed =
        ResolvedExtensionSettingsSchema.safeParse(
            settings,
        );

    if (!parsed.success) {
        throw new Error(
            'ContextOS compilation settings failed validation.',
        );
    }

    return parsed.data;
}

/**
 * Load settings through the authorized
 * background runtime messaging interface.
 *
 * Popup and Workspace must not duplicate
 * storage access or bypass runtime validation.
 *
 * Fail closed when settings cannot be loaded.
 * Do not silently proceed with an unrelated
 * privacy or compilation configuration.
 */
export async function loadCompilationSettings():
    Promise<ResolvedExtensionSettings> {
    try {
        const response =
            await sendRuntimeMessage({
                type: 'GET_SETTINGS',
            });

        if (
            !response.ok ||
            response.type !== 'SETTINGS'
        ) {
            throw new Error(
                'Settings response unavailable.',
            );
        }

        return resolveCompilationSettings(
            response.data,
        );
    } catch {
        // Do not expose arbitrary transport
        // or schema exception details.
        throw new Error(
            'Unable to load ContextOS settings. Check Settings and try again.',
        );
    }
}

/**
 * Resolve common compilation configuration.
 *
 * Explicit operation-level overrides take
 * precedence over persisted defaults.
 *
 * Undefined overrides preserve the saved
 * settings. Explicit false and zero values
 * remain valid.
 *
 * Validate the complete effective token
 * budget before returning configuration.
 */
function resolveEffectiveSettings(
    settings: ResolvedExtensionSettings,
    overrides: GenerateTransferOptions,
): ResolvedExtensionSettings {
    return resolveCompilationSettings({
        ...settings,

        outputFormat:
            overrides.format ??
            settings.outputFormat,
        includeEvidenceMarkers: overrides.includeEvidenceMarkers ?? settings.includeEvidenceMarkers,

        redactSecrets:
            overrides.redactSecrets ??
            settings.redactSecrets,

        excludeBehavioralContext:
            overrides.excludeBehavioralContext ??
            settings.excludeBehavioralContext,

        destinationLimitTokens:
            overrides.destinationLimitTokens ??
            settings.destinationLimitTokens,

        reservedOutputTokens:
            overrides.reservedOutputTokens ??
            settings.reservedOutputTokens,

        overheadAllowanceTokens:
            overrides.overheadAllowanceTokens ??
            settings.overheadAllowanceTokens,
    });
}

/**
 * Construct shared options supported by
 * both normal compilation and session
 * transfer generation.
 */
function buildCommonOptions(
    settings: ResolvedExtensionSettings,
    overrides: GenerateTransferOptions,
): GenerateTransferOptions {
    return {
        format:
            settings.outputFormat,
        includeEvidenceMarkers: settings.includeEvidenceMarkers,

        redactSecrets:
            settings.redactSecrets,

        excludeBehavioralContext:
            settings.excludeBehavioralContext,

        destinationLimitTokens:
            settings.destinationLimitTokens,

        reservedOutputTokens:
            settings.reservedOutputTokens,

        overheadAllowanceTokens:
            settings.overheadAllowanceTokens,

        nextUserRequest:
            overrides.nextUserRequest,
    };
}

/**
 * Convert persisted application settings
 * into the canonical compilation pipeline
 * configuration.
 *
 * Configuration precedence:
 *
 * 1. Explicit operation-level overrides.
 * 2. Persisted application preferences.
 * 3. Schema-defined compatibility defaults.
 *
 * Does not modify the persisted settings
 * or the supplied overrides.
 */
export function buildPipelineOptions(
    settings: ExtensionSettings,
    overrides: PipelineOptions = {},
): PipelineOptions {
    const resolved =
        resolveCompilationSettings(
            settings,
        );

    const effective =
        resolveEffectiveSettings(
            resolved,
            overrides,
        );

    const mode =
        overrides.mode ??
        effective.defaultCompilationMode;

    const customSections =
        overrides.customSections === undefined
            ? undefined
            : [...overrides.customSections];

    // Persisted default modes never select
    // custom compilation automatically.
    //
    // Explicit custom compilation must
    // provide a section selection.
    if (
        mode === 'custom' &&
        (
            customSections === undefined ||
            customSections.length === 0
        )
    ) {
        throw new Error(
            'Custom compilation requires at least one selected CRP section.',
        );
    }

    return {
        ...buildCommonOptions(
            effective,
            overrides,
        ),

        mode,

        customSections:
            mode === 'custom'
                ? customSections
                : undefined,
    };
}

/**
 * Convert application settings into
 * session teleportation configuration.
 *
 * Transfer mode and destination base
 * compatibility remain controlled by
 * the session transfer engine.
 *
 * Do not allow ordinary compilation
 * mode or custom section selection to
 * change the intended transfer scope.
 */
export function buildTransferOptions(
    settings: ExtensionSettings,
    overrides: GenerateTransferOptions = {},
): GenerateTransferOptions {
    const resolved =
        resolveCompilationSettings(
            settings,
        );

    const effective =
        resolveEffectiveSettings(
            resolved,
            overrides,
        );

    return buildCommonOptions(
        effective,
        overrides,
    );
}
