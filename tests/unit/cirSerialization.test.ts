import { describe, expect, it } from 'vitest';
import {
  CIRSerializationError,
  deserializeCIR,
  serializeCIR,
  validateCIRRoundTrip,
} from '../../core/normalization/cirSerializer';
import { createSampleCIRConversation } from '../fixtures/cirFixture';

describe('CIR serialization and round-trip validation', () => {
  it('round-trips a CIR Conversation losslessly including Unicode and multiline code', () => {
    const sample = createSampleCIRConversation();
    const json = serializeCIR(sample, true);
    const restored = deserializeCIR(json);

    expect(restored).toEqual(sample);
    expect(validateCIRRoundTrip(sample)).toBe(true);
  });

  it('throws structured INVALID_JSON error for malformed JSON', () => {
    expect(() => deserializeCIR('{not valid json')).toThrow(CIRSerializationError);

    try {
      deserializeCIR('{not valid json');
    } catch (error) {
      expect(error).toBeInstanceOf(CIRSerializationError);
      expect((error as CIRSerializationError).validationError.code).toBe('INVALID_JSON');
    }
  });

  it('throws structured SCHEMA_VALIDATION_ERROR for invalid CIR structure', () => {
    const invalidPayload = JSON.stringify({ schemaVersion: 1, id: '' });

    try {
      deserializeCIR(invalidPayload);
      expect.fail('Expected deserializeCIR to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(CIRSerializationError);
      const validation = (error as CIRSerializationError).validationError;
      expect(validation.code).toBe('SCHEMA_VALIDATION_ERROR');
      expect(validation.issues.length).toBeGreaterThan(0);
    }
  });
});
