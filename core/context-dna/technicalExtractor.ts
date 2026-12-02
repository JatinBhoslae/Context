import type { Conversation } from '../../types/cir';
import type { TechnicalArtifactIndex, TechnicalArtifactItem } from '../../types/contextDna';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import { createEvidence, segmentSentences } from './textAnalysis';

const KNOWN_LANGUAGES = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Rust',
  'Java',
  'SQL',
  'HTML',
  'CSS',
];

const KNOWN_FRAMEWORKS = [
  'React',
  'Vue',
  'Fastify',
  'Next.js',
  'WXT',
  'Tailwind',
  'Express',
  'FastAPI',
  'Django',
  'Playwright',
  'Vitest',
];

const KNOWN_LIBRARIES = ['Zod', 'Dexie', 'Turndown', 'ESLint', 'Prettier', 'Pydantic', 'Prisma', 'Drizzle', 'Auth.js', 'Lucia', 'cookie-parser'];

const FILE_PATH_REGEX =
  /(?:^|[\s(`'"])([a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+\.[a-zA-Z0-9]{1,8})(?=[\s)`'",.:;]|$)/g;
const API_ENDPOINT_REGEX =
  /\b(?:GET|POST|PUT|PATCH|DELETE)\s+(\/[a-zA-Z0-9_./:-]+)|\b(\/api\/[a-zA-Z0-9_./:-]+)/g;
const COMMAND_REGEX =
  /(?:^|\$\s*|`)((?:npm|pnpm|yarn|npx|git|python|pytest|cargo|go|docker|kubectl)\s+[^`\n]+)/gm;
const FUNCTION_NAME_REGEX = /\b(?:function|def|fn)\s+([a-zA-Z_$][\w$]*)\s*\(|\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|(?:\([^\n]*?\)|[a-zA-Z_$][\w$]*)\s*(?::[^=\n]+)?=>)/g;
const ERROR_PATTERN =
  /(?:\b(?:TypeError|SyntaxError|ReferenceError|RangeError|ValueError|RuntimeError|ModuleNotFoundError|ImportError|AssertionError|ENOENT|EACCES|ECONNREFUSED|ETIMEDOUT|EADDRINUSE)\b|^\s*(?:error|exception|fatal|npm (?:ERR!|error))\s*:|\b(?:command|build|test suite|compilation|installation|request|connection|migration|authentication|deployment)\s+(?:has\s+)?failed\b|\b(?:HTTP|status(?: code)?)\s+[45]\d{2}\b|\b(?:stack trace|traceback \(most recent call last\))\b)/iu;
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
  const seenOccurrences = new Set<string>();

  for (const message of conversation.messages) {
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    const text = activeVersion.normalizedText;
    function addOccurrence(category: TechnicalArtifactItem['category'], value: string, language: string | null = null): void {
      const id = deriveLogicalIdSync('tech', {
        conversationId: conversation.id, messageId: message.id, category, value, language,
      });
      if (seenOccurrences.has(id)) return;
      seenOccurrences.add(id);
      items.push({
        id, category, value, language, sourceMessageId: message.id,
        evidence: createEvidence({
          conversationId: conversation.id, message, supportingText: value,
          extractionMethod: category === 'code-block' ? 'direct-capture' : 'pattern-match',
          assertionStatus: message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant',
        }),
      });
    }

    for (const block of activeVersion.blocks) {
      if (block.type === 'code') {
        if (block.language) {
          addUnique(languages, block.language);
        }
        addOccurrence('code-block', block.code, block.language);

        for (const match of block.code.matchAll(FUNCTION_NAME_REGEX)) {
          const name = match[1] ?? match[2];
          if (name) {
            addUnique(functionNames, name);
            addOccurrence('function-name', name);
          }
        }
      }
    }

    extractKnownTerms(text, KNOWN_LANGUAGES, languages);
    if (/\b(?:Golang|Go programming(?: language)?|Go language|go\s+(?:build|test|run|mod|fmt|get|install|vet)\b|go\.mod)\b/u.test(text)) addUnique(languages, 'Go');
    extractKnownTerms(text, KNOWN_FRAMEWORKS, frameworks);
    extractKnownTerms(text, KNOWN_LIBRARIES, libraries);
    if (/\bpg\s+(?:database\s+)?client\b|\bfrom\s+['"]pg['"]|\brequire\(['"]pg['"]\)/i.test(text)) addUnique(libraries, 'pg');

    for (const match of text.matchAll(FILE_PATH_REGEX)) {
      if (match[1] && !/^Lucia\/Auth\.js$/i.test(match[1])) {
        addUnique(filePaths, match[1]);
        addOccurrence('file-path', match[1]);
      }
    }

    for (const match of text.matchAll(API_ENDPOINT_REGEX)) {
      const endpoint = match[1] ?? match[2];
      if (endpoint) {
        const clean = endpoint.replace(/[.,;:!?]+$/, '');
        addUnique(apiEndpoints, clean);
        addOccurrence('api-endpoint', clean);
      }
    }

    for (const match of text.matchAll(COMMAND_REGEX)) {
      if (match[1]) {
        if (/^go\s+(?!(?:build|test|run|mod|fmt|get|install|vet)\b)/iu.test(match[1])) continue;
        addUnique(commands, match[1]);
        addOccurrence('command', match[1].trim());
      }
    }

    for (const sentence of segmentSentences(text)) {
      if (ERROR_PATTERN.test(sentence)) {
        addOccurrence('error-message', sentence);
      } else if (TROUBLESHOOT_PATTERN.test(sentence)) {
        addOccurrence('troubleshooting-attempt', sentence);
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
