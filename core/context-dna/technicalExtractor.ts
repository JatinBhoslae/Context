import type { Conversation } from '../../types/cir';
import type { TechnicalArtifactIndex, TechnicalArtifactItem } from '../../types/contextDna';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import { createEvidence, segmentSentences } from './textAnalysis';

const KNOWN_LANGUAGES = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Rust',
  'Go',
  'Java',
  'SQL',
  'HTML',
  'CSS',
];

const KNOWN_FRAMEWORKS = [
  'React',
  'Next.js',
  'WXT',
  'Tailwind',
  'Express',
  'FastAPI',
  'Django',
  'Playwright',
  'Vitest',
];

const KNOWN_LIBRARIES = ['Zod', 'Dexie', 'Turndown', 'ESLint', 'Prettier', 'Pydantic', 'Prisma'];

const FILE_PATH_REGEX =
  /(?:^|[\s(`'"])([a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+\.[a-zA-Z0-9]{1,8})(?=[\s)`'",.:;]|$)/g;
const API_ENDPOINT_REGEX =
  /\b(?:GET|POST|PUT|PATCH|DELETE)\s+(\/[a-zA-Z0-9_./:-]+)|\b(\/api\/[a-zA-Z0-9_./:-]+)/g;
const COMMAND_REGEX =
  /(?:^|\$\s*|`)((?:npm|pnpm|yarn|npx|git|python|pytest|cargo|go|docker|kubectl)\s+[^`\n]+)/gm;
const FUNCTION_NAME_REGEX = /\b(?:function|def|fn|const)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:=|\()/g;
const ERROR_PATTERN =
  /\b(error|exception|failed|TypeError|SyntaxError|ReferenceError|ENOENT|EACCES)\b/i;
const TROUBLESHOOT_PATTERN =
  /\b(tried|attempted|workaround|fixed by|resolved by|debugging|restarted)\b/i;

function addUnique(set: Set<string>, value: string): void {
  if (value.trim().length > 0) {
    set.add(value.trim());
  }
}

export function extractTechnicalContext(conversation: Conversation): TechnicalArtifactIndex {
  const languages = new Set<string>();
  const frameworks = new Set<string>();
  const libraries = new Set<string>();
  const filePaths = new Set<string>();
  const functionNames = new Set<string>();
  const apiEndpoints = new Set<string>();
  const commands = new Set<string>();
  const items: TechnicalArtifactItem[] = [];

  for (const message of conversation.messages) {
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    const text = activeVersion.normalizedText;

    for (const block of activeVersion.blocks) {
      if (block.type === 'code') {
        if (block.language) {
          addUnique(languages, block.language);
        }
        items.push({
          id: deriveLogicalIdSync('tech', { conversationId: conversation.id, value: block.code }),
          category: 'code-block',
          value: block.code,
          language: block.language,
          sourceMessageId: message.id,
          evidence: createEvidence({
            conversationId: conversation.id,
            message,
            supportingText: block.code.slice(0, 200),
            extractionMethod: 'direct-capture',
            assertionStatus:
              message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant',
          }),
        });

        for (const match of block.code.matchAll(FUNCTION_NAME_REGEX)) {
          if (match[1]) {
            addUnique(functionNames, match[1]);
          }
        }
      }
    }

    extractKnownTerms(text, KNOWN_LANGUAGES, languages);
    extractKnownTerms(text, KNOWN_FRAMEWORKS, frameworks);
    extractKnownTerms(text, KNOWN_LIBRARIES, libraries);

    for (const match of text.matchAll(FILE_PATH_REGEX)) {
      if (match[1]) {
        addUnique(filePaths, match[1]);
      }
    }

    for (const match of text.matchAll(API_ENDPOINT_REGEX)) {
      const endpoint = match[1] ?? match[2];
      if (endpoint) {
        addUnique(apiEndpoints, endpoint.replace(/[.,;:!?]+$/, ''));
      }
    }

    for (const match of text.matchAll(COMMAND_REGEX)) {
      if (match[1]) {
        addUnique(commands, match[1]);
      }
    }

    for (const sentence of segmentSentences(text)) {
      if (ERROR_PATTERN.test(sentence)) {
        items.push({
          id: deriveLogicalIdSync('tech', { conversationId: conversation.id, value: sentence }),
          category: 'error-message',
          value: sentence,
          language: null,
          sourceMessageId: message.id,
          evidence: createEvidence({
            conversationId: conversation.id,
            message,
            supportingText: sentence,
            extractionMethod: 'pattern-match',
            assertionStatus:
              message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant',
          }),
        });
      } else if (TROUBLESHOOT_PATTERN.test(sentence)) {
        items.push({
          id: deriveLogicalIdSync('tech', { conversationId: conversation.id, value: sentence }),
          category: 'troubleshooting-attempt',
          value: sentence,
          language: null,
          sourceMessageId: message.id,
          evidence: createEvidence({
            conversationId: conversation.id,
            message,
            supportingText: sentence,
            extractionMethod: 'pattern-match',
            assertionStatus:
              message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant',
          }),
        });
      }
    }
  }

  return {
    languages: [...languages],
    frameworks: [...frameworks],
    libraries: [...libraries],
    filePaths: [...filePaths],
    functionNames: [...functionNames],
    apiEndpoints: [...apiEndpoints],
    commands: [...commands],
    items,
  };
}

function extractKnownTerms(text: string, dictionary: string[], target: Set<string>): void {
  for (const term of dictionary) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(text)) {
      target.add(term);
    }
  }
}
