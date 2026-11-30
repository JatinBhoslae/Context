import {
  detectChatGptExportCompatibility,
  importChatGptExport,
} from '../importers/chatgptExportImporter';
import {
  detectGenericJsonCompatibility,
  importGenericJson,
} from '../importers/genericJsonImporter';
import {
  detectMarkdownTranscriptCompatibility,
  importMarkdownConversation,
} from '../importers/markdownImporter';
import { detectPastedTextCompatibility, importPastedText } from '../importers/pastedTextImporter';
import type { PlatformAdapter } from './base';

export const chatGptExportAdapter: PlatformAdapter = {
  id: 'chatgpt-export',
  platform: 'chatgpt',
  priority: 100,
  getCapabilities() {
    return {
      platform: 'chatgpt',
      displayName: 'ChatGPT Official Export (conversations.json)',
      supportsImport: true,
      supportsLiveDomExtraction: false,
      authorizedDomOnly: true,
      canExtractTimestamps: true,
      canExtractBranches: true,
      canExtractAttachments: true,
      canExtractArtifacts: false,
      canExtractCitations: true,
      canVerifyCompleteness: true,
      notes:
        'Parses official OpenAI conversations.json exports including mapping trees, branches, timestamps, citations, and attachment references.',
    };
  },
  detectCompatibility: detectChatGptExportCompatibility,
  capture: importChatGptExport,
};

export const genericJsonAdapter: PlatformAdapter = {
  id: 'generic-json',
  platform: 'generic-json',
  priority: 80,
  getCapabilities() {
    return {
      platform: 'generic-json',
      displayName: 'Generic Structured JSON',
      supportsImport: true,
      supportsLiveDomExtraction: false,
      authorizedDomOnly: true,
      canExtractTimestamps: true,
      canExtractBranches: true,
      canExtractAttachments: true,
      canExtractArtifacts: true,
      canExtractCitations: true,
      canVerifyCompleteness: true,
      notes:
        'Imports structured JSON message arrays or conversation envelopes, including HTML-to-Markdown normalization via Turndown.',
    };
  },
  detectCompatibility: detectGenericJsonCompatibility,
  capture: importGenericJson,
};

export const markdownTranscriptAdapter: PlatformAdapter = {
  id: 'markdown-transcript',
  platform: 'markdown',
  priority: 60,
  getCapabilities() {
    return {
      platform: 'markdown',
      displayName: 'Markdown Conversation Transcript',
      supportsImport: true,
      supportsLiveDomExtraction: false,
      authorizedDomOnly: true,
      canExtractTimestamps: true,
      canExtractBranches: false,
      canExtractAttachments: false,
      canExtractArtifacts: false,
      canExtractCitations: false,
      canVerifyCompleteness: false,
      notes:
        'Imports Markdown transcripts with role headers while preserving code indentation, tables, and math outside code fences.',
    };
  },
  detectCompatibility: detectMarkdownTranscriptCompatibility,
  capture: importMarkdownConversation,
};

export const pastedTextAdapter: PlatformAdapter = {
  id: 'pasted-text',
  platform: 'pasted-text',
  priority: 20,
  getCapabilities() {
    return {
      platform: 'pasted-text',
      displayName: 'Pasted Conversation Text',
      supportsImport: true,
      supportsLiveDomExtraction: false,
      authorizedDomOnly: true,
      canExtractTimestamps: false,
      canExtractBranches: false,
      canExtractAttachments: false,
      canExtractArtifacts: false,
      canExtractCitations: false,
      canVerifyCompleteness: false,
      notes:
        'Imports pasted transcripts with speaker prefixes or preserves unattributed text verbatim with explicit completeness warnings.',
    };
  },
  detectCompatibility: detectPastedTextCompatibility,
  capture: importPastedText,
};
