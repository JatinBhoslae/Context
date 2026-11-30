import { describe, expect, it } from 'vitest';
import { captureConversation } from '../../core/capture/captureEngine';
import { validateConversationIntegrity } from '../../core/integrity/integrityValidator';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { redactSensitiveText } from '../../core/privacy/privacyEngine';
import { estimateTokens, splitPromptIntoParts } from '../../core/tokenization/tokenManager';

describe('Token Management, Privacy & Context Integrity', () => {
  it('estimates tokens locally and warns on oversized prompts', () => {
    const text = 'word '.repeat(500);
    const report = estimateTokens(text, {
      destinationLimitTokens: 200,
      reservedOutputTokens: 50,
    });

    expect(report.estimationMethod).toBe('heuristic-chars-per-token-4');
    expect(report.oversized).toBe(true);
    expect(report.warnings.length).toBeGreaterThan(0);
    expect(report.budgetGuidance).toContain('does not bypass');

    const parts = splitPromptIntoParts(text, 500);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0]).toContain('[Part 1 of');
  });

  it('redacts common secrets without mutating the original string', () => {
    const original =
      'Use api_key=sk-1234567890abcdef123456 and postgres://admin:secret123@localhost:5432/db';
    const result = redactSensitiveText(original);

    expect(result.redactedText).not.toContain('sk-1234567890abcdef123456');
    expect(result.redactedText).not.toContain('secret123');
    expect(result.findings.length).toBeGreaterThanOrEqual(2);
    expect(original).toContain('sk-1234567890abcdef123456');
  });

  it('validates CIR integrity and distinguishes structural validity from completeness', async () => {
    const captured = captureConversation({ rawContent: 'User: Hello\nAssistant: Hi!' });
    expect(captured.ok).toBe(true);
    if (!captured.ok) {
      return;
    }
    const cir = await convertCapturedConversationToCIR(captured.conversation);
    const validation = await validateConversationIntegrity(cir);

    expect(validation.structurallyValid).toBe(true);
    expect(validation.report.valid).toBe(true);
    expect(validation.report.verifiedHashes).toBe(2);
    // Pasted text has completenessVerified: false
    expect(validation.historicallyComplete).toBe(false);
  });

  it('detects tampered content hash in integrity validation', async () => {
    const captured = captureConversation({ rawContent: 'User: Hello' });
    if (!captured.ok) {
      return;
    }
    const cir = await convertCapturedConversationToCIR(captured.conversation);
    const firstMsg = cir.messages[0];
    if (firstMsg?.versions[0]) {
      firstMsg.versions[0].normalizedText = 'Tampered!';
    }

    const validation = await validateConversationIntegrity(cir);
    expect(validation.report.valid).toBe(false);
    expect(validation.report.issues.some((i) => i.code === 'CONTENT_HASH_MISMATCH')).toBe(true);
  });
});
