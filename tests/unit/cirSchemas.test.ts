import { describe, expect, it } from 'vitest';
import {
  assertionStatusSchema,
  contentBlockSchema,
  conversationSchema,
  contextFactSchema,
} from '../../schemas/cir';
import {
  createAllContentBlocks,
  createSampleCIRConversation,
  createSampleEvidence,
} from '../fixtures/cirFixture';

describe('CIR Zod schemas', () => {
  it('validates a complete CIR Conversation with all 22 data models', () => {
    const sample = createSampleCIRConversation();
    const result = conversationSchema.safeParse(sample);
    expect(result.success).toBe(true);
  });

  it('validates all 10 typed ContentBlock variants', () => {
    const blocks = createAllContentBlocks();
    expect(blocks).toHaveLength(10);
    for (const block of blocks) {
      const result = contentBlockSchema.safeParse(block);
      expect(result.success).toBe(true);
    }
  });

  it('supports all required assertion statuses', () => {
    const statuses = [
      'explicitly-stated',
      'suggested-by-assistant',
      'confirmed-by-user',
      'heuristically-inferred',
      'superseded',
      'rejected',
      'unknown',
    ] as const;

    for (const status of statuses) {
      expect(assertionStatusSchema.safeParse(status).success).toBe(true);
    }
  });

  it('requires evidence on derived context records', () => {
    const invalidFact = {
      id: 'fact-no-ev',
      subject: 'A',
      predicate: 'is',
      object: 'B',
      statement: 'A is B',
      confidence: 0.9,
      evidence: [],
    };

    expect(contextFactSchema.safeParse(invalidFact).success).toBe(false);

    const validFact = {
      ...invalidFact,
      evidence: [createSampleEvidence({ assertionStatus: 'suggested-by-assistant' })],
    };
    expect(contextFactSchema.safeParse(validFact).success).toBe(true);
  });
});
