export type OutputFormat = 'markdown' | 'plain-text';

export interface ExtensionSettings {
  schemaVersion: 1;
  outputFormat: OutputFormat;
  includeEvidenceMarkers: boolean;
  strictPrivacyMode: boolean;
  confirmBeforeOverwrite: boolean;
  updatedAt: string | null;
}

export interface PartialExtensionSettings {
  outputFormat?: OutputFormat | undefined;
  includeEvidenceMarkers?: boolean | undefined;
  strictPrivacyMode?: boolean | undefined;
  confirmBeforeOverwrite?: boolean | undefined;
}

export interface ExtensionStatus {
  extensionName: 'ContextOS';
  version: string;
  manifestVersion: 3;
  storageBackend: 'chrome.storage.local';
  offlineReady: true;
  capturePipelineReady: boolean;
}

export type RuntimeRequest =
  | { type: 'GET_STATUS' }
  | { type: 'GET_SETTINGS' }
  | { type: 'UPDATE_SETTINGS'; payload: PartialExtensionSettings }
  | { type: 'RESET_SETTINGS' };

export type RuntimeErrorCode =
  'INVALID_REQUEST' | 'STORAGE_ERROR' | 'UNAVAILABLE' | 'UNKNOWN_ERROR';

export interface RuntimeErrorPayload {
  code: RuntimeErrorCode;
  message: string;
}

export type RuntimeResponse =
  | { ok: true; type: 'STATUS'; data: ExtensionStatus }
  | { ok: true; type: 'SETTINGS'; data: ExtensionSettings }
  | { ok: false; error: RuntimeErrorPayload };
