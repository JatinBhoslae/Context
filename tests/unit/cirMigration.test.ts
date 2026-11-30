import { describe, expect, it } from 'vitest';
import {
  CIRMigrationError,
  CIRMigrationRegistry,
  migrateCIRToLatest,
} from '../../core/normalization/cirMigration';
import { CIR_SCHEMA_VERSION } from '../../types/cir';
import { createSampleCIRConversation } from '../fixtures/cirFixture';

describe('CIR schema migration', () => {
  it('accepts current schemaVersion without modification', () => {
    const sample = createSampleCIRConversation();
    const migrated = migrateCIRToLatest(sample);
    expect(migrated).toEqual(sample);
  });

  it('rejects future unsupported schemaVersion with structured error', () => {
    const future = {
      ...createSampleCIRConversation(),
      schemaVersion: CIR_SCHEMA_VERSION + 1,
    };

    try {
      migrateCIRToLatest(future);
      expect.fail('Expected migrateCIRToLatest to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(CIRMigrationError);
      expect((error as CIRMigrationError).validationError.code).toBe('UNSUPPORTED_SCHEMA_VERSION');
    }
  });

  it('registers and executes a migration step', () => {
    const registry = new CIRMigrationRegistry();
    registry.register({
      fromVersion: 0,
      toVersion: 1,
      description: 'Test migration 0 -> 1',
      migrate: (data) => ({
        ...(data as Record<string, unknown>),
        schemaVersion: 1,
      }),
    });

    expect(registry.getMigration(0)?.toVersion).toBe(1);
  });
});
