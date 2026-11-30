import type { CIRValidationError, Conversation } from '../../types/cir';
import { conversationSchema } from '../../schemas/cir';
import { canonicalStringify } from '../integrity/contentHash';
import { CIRMigrationError, migrateCIRToLatest } from './cirMigration';

export class CIRSerializationError extends Error {
  readonly validationError: CIRValidationError;

  constructor(validationError: CIRValidationError) {
    super(validationError.message);
    this.name = 'CIRSerializationError';
    this.validationError = validationError;
  }
}

/**
 * Serializes a validated CIR Conversation to JSON, preserving Unicode, multiline content, and code.
 */
export function serializeCIR(conversation: Conversation, pretty = false): string {
  const parsed = conversationSchema.safeParse(conversation);
  if (!parsed.success) {
    throw new CIRSerializationError({
      code: 'SCHEMA_VALIDATION_ERROR',
      message: 'Cannot serialize invalid CIR Conversation.',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  return pretty ? JSON.stringify(parsed.data, null, 2) : JSON.stringify(parsed.data);
}

/**
 * Deserializes a JSON string into a validated CIR Conversation, running migrations if needed.
 */
export function deserializeCIR(json: string): Conversation {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new CIRSerializationError({
      code: 'INVALID_JSON',
      message: error instanceof Error ? error.message : 'Invalid JSON input.',
      issues: [{ path: '', message: 'Malformed JSON' }],
    });
  }

  try {
    return migrateCIRToLatest(raw);
  } catch (error) {
    if (error instanceof CIRMigrationError) {
      throw new CIRSerializationError(error.validationError);
    }
    throw error;
  }
}

/**
 * Validates that a CIR Conversation survives JSON serialization and deserialization losslessly.
 */
export function validateCIRRoundTrip(conversation: Conversation): boolean {
  const serialized = serializeCIR(conversation);
  const restored = deserializeCIR(serialized);
  return canonicalStringify(conversation) === canonicalStringify(restored);
}
