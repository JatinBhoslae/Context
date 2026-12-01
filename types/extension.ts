import type { CaptureInput } from './capture';

import type {
  CompilationMode,
  CompilerFormat,
} from './compiler';

/**
 * Reuse the canonical compiler format type
 * instead of maintaining duplicate definitions.
 */
export type OutputFormat = CompilerFormat;

/**
 * Default compilation modes available
 * through application settings.
 *
 * Custom compilation requires explicit
 * section selection and is configured
 * separately.
 */
export type DefaultCompilationMode =
  Exclude<CompilationMode, 'custom'>;

/**
 * Application appearance preference.
 */
export type ExtensionTheme =
  | 'light'
  | 'dark'
  | 'system';

/**
 * Complete compilation and application defaults.
 *
 * Numeric token settings must be validated
 * against the canonical token budget rules.
 */
export interface CompilationDefaults {
  defaultCompilationMode:
  DefaultCompilationMode;

  destinationLimitTokens: number;

  reservedOutputTokens: number;

  overheadAllowanceTokens: number;

  redactSecrets: boolean;

  excludeBehavioralContext: boolean;

  theme: ExtensionTheme;
}

/**
 * Allows older persisted settings records
 * to omit newly introduced fields.
 *
 * Explicit undefined values are supported
 * for compatibility with optional schema
 * fields and exactOptionalPropertyTypes.
 */
export type OptionalCompilationDefaults = {
  [Key in keyof CompilationDefaults]?:
  CompilationDefaults[Key] | undefined;
};

/**
 * Persisted extension settings.
 *
 * Existing version 1 records remain
 * compatible during settings migration.
 */
export interface ExtensionSettings
  extends OptionalCompilationDefaults {
  schemaVersion: 1;

  outputFormat: OutputFormat;

  includeEvidenceMarkers: boolean;

  strictPrivacyMode: boolean;

  confirmBeforeOverwrite: boolean;

  updatedAt: string | null;
}

/**
 * Fully normalized application settings.
 *
 * All compilation defaults are guaranteed
 * to be present after storage validation
 * and migration.
 *
 * Popup and Workspace should consume
 * this resolved representation.
 */
export type ResolvedExtensionSettings =
  ExtensionSettings & CompilationDefaults;

/**
 * Settings update payload.
 *
 * Only user-configurable fields may be
 * updated through runtime messaging.
 *
 * Schema version and modification timestamp
 * remain controlled by the storage layer.
 */
export interface PartialExtensionSettings
  extends OptionalCompilationDefaults {
  outputFormat?:
  OutputFormat | undefined;

  includeEvidenceMarkers?:
  boolean | undefined;

  strictPrivacyMode?:
  boolean | undefined;

  confirmBeforeOverwrite?:
  boolean | undefined;
}

/**
 * Runtime extension capability report.
 */
export interface ExtensionStatus {
  extensionName: 'ContextOS';

  version: string;

  manifestVersion: 3;

  storageBackend:
  'chrome.storage.local';

  offlineReady: true;

  capturePipelineReady: boolean;
}

/**
 * Supported internal runtime commands.
 */
export type RuntimeRequest =
  | {
    type: 'GET_STATUS';
  }
  | {
    type: 'GET_SETTINGS';
  }
  | {
    type: 'UPDATE_SETTINGS';

    payload:
    PartialExtensionSettings;
  }
  | {
    type: 'RESET_SETTINGS';
  }
  | {
    type: 'TAKE_WORKSPACE_SOURCE';
    token: string;
  };

/**
 * Stable runtime error codes.
 */
export type RuntimeErrorCode =
  | 'INVALID_REQUEST'
  | 'STORAGE_ERROR'
  | 'UNAVAILABLE'
  | 'UNKNOWN_ERROR';

/**
 * Sanitized error response payload.
 */
export interface RuntimeErrorPayload {
  code: RuntimeErrorCode;

  message: string;
}

/**
 * Typed runtime response contract.
 *
 * The current settings response remains
 * backward-compatible while the storage
 * migration is implemented.
 */
export type RuntimeResponse =
  | {
    ok: true;

    type: 'STATUS';

    data: ExtensionStatus;
  }
  | {
    ok: true;

    type: 'SETTINGS';

    data: ExtensionSettings;
  }
  | {
    ok: true;
    type: 'WORKSPACE_SOURCE';
    data: CaptureInput;
  }
  | {
    ok: false;

    error: RuntimeErrorPayload;
  };
