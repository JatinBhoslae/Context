
import { encode } from 'gpt-tokenizer/encoding/cl100k_base';
import { describe, expect, it } from 'vitest';

import { captureConversation } from '../../core/capture/captureEngine';
import { validateConversationIntegrity } from '../../core/integrity/integrityValidator';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { redactSensitiveText } from '../../core/privacy/privacyEngine';

import {
  countLocalTokens,
  estimateTokens,
  resolveTokenBudget,
  splitPromptIntoParts,
} from '../../core/tokenization/tokenManager';

describe('Token Management, Privacy & Context Integrity', () => {
  describe('Local BPE Tokenizer', () => {
    it('returns zero tokens for empty text', () => {
      expect(countLocalTokens('')).toBe(0);
    });

    it('correctly counts simple English text', () => {
      expect(countLocalTokens('hello world')).toBe(2);
    });

    it.each([
      'Hello, how are you?',
      'const value = await fetch("/api/users");',
      '{"name":"ContextOS","version":1}',
      '## Markdown heading\n- First item',
      'नमस्कार, तुम्ही कसे आहात?',
      '你好，世界',
      'Hello 🚀 🌍',
      'camelCase snake_case PascalCase',
      '<|endoftext|>',
    ])('matches the reference BPE tokenizer for %s', (text) => {
      const expected = encode(text, {
        allowedSpecial: new Set<string>(),
        disallowedSpecial: new Set<string>(),
      }).length;

      expect(countLocalTokens(text)).toBe(expected);
    });

    it('treats special-token spellings as ordinary text', () => {
      expect(() =>
        countLocalTokens('<|endoftext|>'),
      ).not.toThrow();

      expect(
        countLocalTokens('<|endoftext|>'),
      ).toBeGreaterThan(1);
    });

    it('reports the correct tokenizer and encoding', () => {
      const report = estimateTokens('hello world');

      expect(report.estimationMethod).toBe(
        'local-bpe-tokenizer',
      );

      expect(report.encoding).toBe('cl100k_base');
      expect(report.estimatedTokenCount).toBe(2);
      expect(report.characterCount).toBe(11);
      expect(report.wordCount).toBe(2);
    });
  });

  describe('Canonical Token Budget', () => {
    it('resolves the default token budget', () => {
      const budget = resolveTokenBudget();

      expect(budget.destinationLimitTokens).toBe(128_000);
      expect(budget.reservedOutputTokens).toBe(4_096);
      expect(budget.overheadAllowanceTokens).toBe(0);

      expect(
        budget.availablePromptBudgetTokens,
      ).toBe(123_904);
    });

    it('adjusts the default output reserve for smaller limits', () => {
      const budget = resolveTokenBudget({
        destinationLimitTokens: 2048,
      });

      expect(budget.reservedOutputTokens).toBe(512);

      expect(
        budget.availablePromptBudgetTokens,
      ).toBe(1536);
    });

    it('accounts for reserved output and overhead tokens', () => {
      const budget = resolveTokenBudget({
        destinationLimitTokens: 4096,
        reservedOutputTokens: 1024,
        overheadAllowanceTokens: 128,
      });

      expect(
        budget.availablePromptBudgetTokens,
      ).toBe(2944);
    });

    it('accepts explicitly undefined optional values', () => {
      const budget = resolveTokenBudget({
        destinationLimitTokens: undefined,
        reservedOutputTokens: undefined,
        overheadAllowanceTokens: undefined,
      });

      expect(
        budget.availablePromptBudgetTokens,
      ).toBe(123_904);
    });

    it('supports zero output reserve and zero overhead', () => {
      const budget = resolveTokenBudget({
        destinationLimitTokens: 1000,
        reservedOutputTokens: 0,
        overheadAllowanceTokens: 0,
      });

      expect(
        budget.availablePromptBudgetTokens,
      ).toBe(1000);
    });

    it.each([
      0,
      -100,
      100.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ])('rejects invalid destination limit %s', (value) => {
      expect(() =>
        resolveTokenBudget({
          destinationLimitTokens: value,
        }),
      ).toThrow('Invalid destinationLimitTokens');
    });

    it.each([
      -1,
      10.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ])('rejects invalid output reserve %s', (value) => {
      expect(() =>
        resolveTokenBudget({
          reservedOutputTokens: value,
        }),
      ).toThrow('Invalid reservedOutputTokens');
    });

    it.each([
      -1,
      2.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ])('rejects invalid overhead allowance %s', (value) => {
      expect(() =>
        resolveTokenBudget({
          overheadAllowanceTokens: value,
        }),
      ).toThrow('Invalid overheadAllowanceTokens');
    });

    it('rejects budgets with no available prompt capacity', () => {
      expect(() =>
        resolveTokenBudget({
          destinationLimitTokens: 100,
          reservedOutputTokens: 80,
          overheadAllowanceTokens: 20,
        }),
      ).toThrow('Impossible token budget');
    });

    it('rejects budgets exceeding destination capacity', () => {
      expect(() =>
        resolveTokenBudget({
          destinationLimitTokens: 100,
          reservedOutputTokens: 200,
        }),
      ).toThrow('Impossible token budget');
    });
  });

  describe('Token Estimation Reports', () => {
    it('warns when the prompt exceeds the available budget', () => {
      const text = 'word '.repeat(500);

      const report = estimateTokens(text, {
        destinationLimitTokens: 200,
        reservedOutputTokens: 50,
      });

      expect(report.estimationMethod).toBe(
        'local-bpe-tokenizer',
      );

      expect(report.encoding).toBe('cl100k_base');
      expect(report.availablePromptBudgetTokens).toBe(150);
      expect(report.oversized).toBe(true);

      expect(
        report.warnings.length,
      ).toBeGreaterThan(0);

      expect(
        report.budgetGuidance,
      ).toContain('does not bypass');
    });

    it('reports a valid prompt within budget', () => {
      const report = estimateTokens('hello world', {
        destinationLimitTokens: 100,
        reservedOutputTokens: 20,
        overheadAllowanceTokens: 10,
      });

      expect(report.availablePromptBudgetTokens).toBe(70);
      expect(report.estimatedTokenCount).toBe(2);
      expect(report.oversized).toBe(false);
      expect(report.warnings).toEqual([]);
      expect(report.budgetGuidance).toBeNull();
      expect(report.utilizationRatio).toBeCloseTo(2 / 70);
    });

    it('accepts a prompt exactly at the token budget', () => {
      const text = 'hello world';
      const tokens = countLocalTokens(text);

      const report = estimateTokens(text, {
        destinationLimitTokens: tokens + 10,
        reservedOutputTokens: 10,
      });

      expect(report.oversized).toBe(false);
      expect(report.utilizationRatio).toBe(1);
    });

    it('handles an empty prompt correctly', () => {
      const report = estimateTokens('');

      expect(report.characterCount).toBe(0);
      expect(report.wordCount).toBe(0);
      expect(report.estimatedTokenCount).toBe(0);
      expect(report.utilizationRatio).toBe(0);
      expect(report.oversized).toBe(false);
    });
  });

  describe('Ordered Prompt Splitting', () => {
    it('splits long prompts into ordered parts', () => {
      const text = 'word '.repeat(500);
      const parts = splitPromptIntoParts(text, 500);

      expect(parts.length).toBeGreaterThan(1);
      expect(parts[0]).toContain('[Part 1 of');

      const reconstructed = parts
        .map((part) =>
          part.replace(/^\[Part \d+ of \d+\]\n/, ''),
        )
        .join('');

      expect(reconstructed).toBe(text);
    });

    it('does not split short prompts unnecessarily', () => {
      expect(
        splitPromptIntoParts('hello world', 100),
      ).toEqual(['hello world']);
    });

    it('preserves Unicode surrogate pairs', () => {
      const text = 'A🚀B🌍C';
      const parts = splitPromptIntoParts(text, 2);

      const payloads = parts.map((part) =>
        part.replace(/^\[Part \d+ of \d+\]\n/, ''),
      );

      expect(payloads.join('')).toBe(text);

      for (const payload of payloads) {
        expect(payload).not.toMatch(
          /^[\uDC00-\uDFFF]/,
        );

        expect(payload).not.toMatch(
          /[\uD800-\uDBFF]$/,
        );
      }
    });

    it.each([
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ])('rejects invalid part size %s', (value) => {
      expect(() =>
        splitPromptIntoParts('hello world', value),
      ).toThrow(
        'maxCharsPerPart must be a positive safe integer',
      );
    });
  });

  describe('Privacy', () => {
    it('redacts common secrets without mutating the original string', () => {
      const original =
        'Use api_key=sk-1234567890abcdef123456 and postgres://admin:secret123@localhost:5432/db';

      const result = redactSensitiveText(original);

      expect(result.redactedText).not.toContain(
        'sk-1234567890abcdef123456',
      );

      expect(result.redactedText).not.toContain(
        'secret123',
      );

      expect(
        result.findings.length,
      ).toBeGreaterThanOrEqual(2);

      expect(original).toContain(
        'sk-1234567890abcdef123456',
      );
    });
  });

  describe('Context Integrity', () => {
    it('distinguishes structural validity from historical completeness', async () => {
      const captured = captureConversation({
        rawContent: 'User: Hello\nAssistant: Hi!',
      });

      expect(captured.ok).toBe(true);

      if (!captured.ok) {
        throw new Error('Failed to capture conversation');
      }

      const cir = await convertCapturedConversationToCIR(
        captured.conversation,
      );

      const validation = await validateConversationIntegrity(
        cir,
      );

      expect(validation.structurallyValid).toBe(true);
      expect(validation.report.valid).toBe(true);
      expect(validation.report.verifiedHashes).toBe(2);
      expect(validation.historicallyComplete).toBe(false);
    });

    it('detects tampered content hashes', async () => {
      const captured = captureConversation({
        rawContent: 'User: Hello',
      });

      if (!captured.ok) {
        throw new Error('Failed to capture conversation');
      }

      const cir = await convertCapturedConversationToCIR(
        captured.conversation,
      );

      const firstVersion = cir.messages[0]?.versions[0];

      if (!firstVersion) {
        throw new Error('Missing captured message version');
      }

      firstVersion.normalizedText = 'Tampered!';

      const validation = await validateConversationIntegrity(
        cir,
      );

      expect(validation.report.valid).toBe(false);

      expect(
        validation.report.issues.some(
          (issue) => issue.code === 'CONTENT_HASH_MISMATCH',
        ),
      ).toBe(true);
    });
  });
});
