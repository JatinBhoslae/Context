import type { PlatformCapabilities } from '../types/capture';
import type { PlatformAdapter } from './base';

const PREPARED_PLATFORM_CONFIGS: readonly PlatformCapabilities[] = [
  {
    platform: 'claude',
    displayName: 'Claude',
    supportsImport: false,
    supportsLiveDomExtraction: false,
    authorizedDomOnly: true,
    canExtractTimestamps: false,
    canExtractBranches: false,
    canExtractAttachments: false,
    canExtractArtifacts: false,
    canExtractCitations: false,
    canVerifyCompleteness: false,
    notes:
      'Adapter interface prepared for user-authorized Claude exports/DOM capture in upcoming phases; no private API or token access.',
  },
  {
    platform: 'gemini',
    displayName: 'Gemini',
    supportsImport: false,
    supportsLiveDomExtraction: false,
    authorizedDomOnly: true,
    canExtractTimestamps: false,
    canExtractBranches: false,
    canExtractAttachments: false,
    canExtractArtifacts: false,
    canExtractCitations: false,
    canVerifyCompleteness: false,
    notes:
      'Adapter interface prepared for user-authorized Gemini exports/DOM capture in upcoming phases; no private API or token access.',
  },
  {
    platform: 'perplexity',
    displayName: 'Perplexity',
    supportsImport: false,
    supportsLiveDomExtraction: false,
    authorizedDomOnly: true,
    canExtractTimestamps: false,
    canExtractBranches: false,
    canExtractAttachments: false,
    canExtractArtifacts: false,
    canExtractCitations: false,
    canVerifyCompleteness: false,
    notes:
      'Adapter interface prepared for user-authorized Perplexity exports/DOM capture in upcoming phases; no private API or token access.',
  },
  {
    platform: 'deepseek',
    displayName: 'DeepSeek',
    supportsImport: false,
    supportsLiveDomExtraction: false,
    authorizedDomOnly: true,
    canExtractTimestamps: false,
    canExtractBranches: false,
    canExtractAttachments: false,
    canExtractArtifacts: false,
    canExtractCitations: false,
    canVerifyCompleteness: false,
    notes:
      'Adapter interface prepared for user-authorized DeepSeek exports/DOM capture in upcoming phases; no private API or token access.',
  },
];

function createPreparedPlatformAdapter(capabilities: PlatformCapabilities): PlatformAdapter {
  return {
    id: `${capabilities.platform}-prepared`,
    platform: capabilities.platform,
    priority: 0,
    getCapabilities() {
      return capabilities;
    },
    detectCompatibility() {
      return {
        compatible: false,
        confidence: 0,
        reason: `${capabilities.displayName} native format/live capture adapter is not enabled yet; export as JSON or Markdown to import.`,
      };
    },
    capture() {
      return {
        ok: false,
        error: {
          code: 'UNSUPPORTED_FORMAT',
          message: `${capabilities.displayName} direct capture is not implemented in this phase. Export conversation as Markdown, JSON, or pasted text to import offline.`,
        },
      };
    },
  };
}

export const preparedPlatformAdapters: readonly PlatformAdapter[] = PREPARED_PLATFORM_CONFIGS.map(
  createPreparedPlatformAdapter,
);
