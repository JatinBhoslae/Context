import { CIR_SCHEMA_VERSION, type CIRValidationError, type Conversation } from '../../types/cir';
import { conversationSchema } from '../../schemas/cir';

export interface CIRMigration {
  fromVersion: number;
  toVersion: number;
  description: string;
  migrate: (data: unknown) => unknown;
}

export class CIRMigrationError extends Error {
  readonly validationError: CIRValidationError;

  constructor(validationError: CIRValidationError) {
    super(validationError.message);
    this.name = 'CIRMigrationError';
    this.validationError = validationError;
  }
}

export class CIRMigrationRegistry {
  private readonly migrations = new Map<number, CIRMigration>();

  register(migration: CIRMigration): void {
    if (migration.toVersion <= migration.fromVersion) {
      throw new Error(
        `Invalid CIR migration: toVersion (${String(migration.toVersion)}) must be greater than fromVersion (${String(migration.fromVersion)}).`,
      );
    }
    this.migrations.set(migration.fromVersion, migration);
  }

  getMigration(fromVersion: number): CIRMigration | undefined {
    return this.migrations.get(fromVersion);
  }

  migrateToLatest(data: unknown): Conversation {
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      throw new CIRMigrationError({
        code: 'SCHEMA_VALIDATION_ERROR',
        message: 'CIR payload must be a JSON object.',
        issues: [{ path: '', message: 'Expected object' }],
      });
    }

    const record = data as Record<string, unknown>;
    const rawVersion = record['schemaVersion'];

    if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
      throw new CIRMigrationError({
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        message: 'CIR payload is missing a valid integer schemaVersion.',
        issues: [{ path: 'schemaVersion', message: 'Expected positive integer' }],
      });
    }

    if (rawVersion > CIR_SCHEMA_VERSION) {
      throw new CIRMigrationError({
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        message: `CIR schemaVersion ${String(rawVersion)} is newer than supported version ${String(CIR_SCHEMA_VERSION)}.`,
        issues: [
          {
            path: 'schemaVersion',
            message: `Unsupported future version ${String(rawVersion)}`,
          },
        ],
      });
    }

    let current: unknown = data;
    let currentVersion = rawVersion;

    while (currentVersion < CIR_SCHEMA_VERSION) {
      const migration = this.migrations.get(currentVersion);
      if (!migration) {
        throw new CIRMigrationError({
          code: 'MIGRATION_ERROR',
          message: `No migration registered from CIR schemaVersion ${String(currentVersion)}.`,
          issues: [
            {
              path: 'schemaVersion',
              message: `Missing migration path from version ${String(currentVersion)}`,
            },
          ],
        });
      }

      current = migration.migrate(current);
      currentVersion = migration.toVersion;
    }

    const parsed = conversationSchema.safeParse(current);
    if (!parsed.success) {
      throw new CIRMigrationError({
        code: 'SCHEMA_VALIDATION_ERROR',
        message: 'CIR payload failed schema validation after migration.',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    return parsed.data;
  }
}

export const defaultCIRMigrationRegistry = new CIRMigrationRegistry();

export function migrateCIRToLatest(data: unknown): Conversation {
  return defaultCIRMigrationRegistry.migrateToLatest(data);
}
