
import 'fake-indexeddb/auto';

import { beforeEach, describe, expect, it } from 'vitest';

import { captureConversation } from '../../core/capture/captureEngine';
import { deduplicateMessagesForSession } from '../../core/delta/deltaEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { computeContentHash } from '../../core/integrity/contentHash';
import { countLocalTokens } from '../../core/tokenization/tokenManager';

import {
  generateTransferPackage,
  importConversationIntoSession,
  previewBranchMerge,
} from '../../core/session-state/sessionTeleportation';

import {
  createSession,
  deleteSession,
  exportSessionPackage,
  getSession,
  importSessionPackage,
  resetSession,
  sessionDb,
} from '../../core/storage/sessionStore';

import type {
  TransferMode,
  TransferResult,
} from '../../types/session';

const TRANSFER_MODES: TransferMode[] = [
  'full-session',
  'incremental-delta',
  'checkpoint',
];

const ALL_CRP_SECTIONS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G',
  'H', 'I', 'J', 'K', 'L', 'M', 'N',
];

async function buildCir(
  transcript: string,
  sourceConversationId = 'conv-src-1',
) {
  const captured = captureConversation({
    rawContent: transcript,
    conversationId: sourceConversationId,
  });

  if (!captured.ok) {
    throw new Error('Failed to capture transcript');
  }

  const cir = await convertCapturedConversationToCIR(
    captured.conversation,
  );

  cir.sourceConversationId = sourceConversationId;

  cir.messages.forEach((m, idx) => {
    m.sourceRef.conversationId =
      sourceConversationId;

    m.sourceRef.messageId =
      `${sourceConversationId}-msg-${String(idx)}`;
  });

  return cir;
}

/**
 * Creates a two-version import history with
 * synthetic credentials for privacy testing.
 *
 * The session title contains a synthetic secret
 * so checkpoint mode also exercises redaction,
 * even though it excludes the transcript.
 */
async function buildPrivacyFixture() {
  const titleSecret =
    ['sk', 'fixture'.repeat(4)].join('-');

  const messageSecret =
    ['sk', 'example'.repeat(4)].join('-');

  const session = await createSession(
    `Privacy Transfer ${titleSecret}`,
  );

  const originalCir = await buildCir(
    [
      'User: We will use React.',
      'Assistant: React is selected.',
    ].join('\n'),
    'privacy-source-original',
  );

  const originalSession =
    await importConversationIntoSession(
      session.sessionId,
      originalCir,
    );

  const nextCir = await buildCir(
    [
      `User: Sample credential ${messageSecret}`,
      'Assistant: Keep credentials private.',
    ].join('\n'),
    'privacy-source-next',
  );

  const updatedSession =
    await importConversationIntoSession(
      session.sessionId,
      nextCir,
    );

  return {
    session: updatedSession,
    baseVersion: originalSession.version,
    originalMessageIds:
      originalSession.messages.map(
        (message) => message.id,
      ),
    titleSecret,
    messageSecret,
  };
}

/**
 * Rejects incomplete successful transfer results.
 */
function requireCompilation(
  result: TransferResult,
) {
  const compilation = result.compilation;

  if (!compilation) {
    throw new Error(
      'Expected successful transfer compilation metadata.',
    );
  }

  return compilation;
}

describe(
  'Session Teleportation & Context Delta Engine',
  () => {
    beforeEach(async () => {
      await sessionDb.sessions.clear();
    });

    describe('Existing Session Functionality', () => {
      it('creates, exports, imports, resets, and deletes a logical session', async () => {
        const session = await createSession(
          'My Project',
        );

        expect(session.version).toBe(1);

        const exported = await exportSessionPackage(
          session.sessionId,
        );

        await deleteSession(session.sessionId);

        expect(
          await getSession(session.sessionId),
        ).toBeUndefined();

        const imported = await importSessionPackage(
          exported,
        );

        expect(imported.sessionId).toBe(
          session.sessionId,
        );

        const reset = await resetSession(
          session.sessionId,
        );

        expect(reset.version).toBe(2);
        expect(reset.messages).toHaveLength(0);
      });

      it('supports idempotent re-imports and preserves legitimate repeated messages', async () => {
        const session = await createSession(
          'Teleport Session',
        );

        const cir1 = await buildCir(
          'User: continue\nAssistant: Step 1\nUser: continue',
          'c1',
        );

        const updated1 =
          await importConversationIntoSession(
            session.sessionId,
            cir1,
          );

        expect(updated1.messages).toHaveLength(3);

        // Idempotent re-import of same conversation.
        const updated2 =
          await importConversationIntoSession(
            session.sessionId,
            cir1,
          );

        expect(updated2.messages).toHaveLength(3);

        expect(updated2.version).toBe(
          updated1.version,
        );
      });

      it('skips recursive CRP v1.0 prompt messages during deduplication', async () => {
        const cir = await buildCir(
          'User: Context Rehydration Protocol (CRP v1.0)\n## [A] Initialization Instructions\n## [L] Original Conversation Transcript',
          'c-crp',
        );

        const deduped =
          deduplicateMessagesForSession(
            [],
            cir.messages,
          );

        expect(
          deduped.skippedRecursivePrompts,
        ).toBe(1);

        expect(deduped.added).toHaveLength(0);
      });

      it('detects conflicting confirmed decisions in branch merge preview', async () => {
        const session = await createSession(
          'Branch Merge',
        );

        const cir1 = await buildCir(
          'User: We will use Zod for validation.',
          'b1',
        );

        const cir2 = await buildCir(
          'User: We will use Yup for validation.',
          'b2',
        );

        await importConversationIntoSession(
          session.sessionId,
          cir1,
          'branch-a',
        );

        const s2 =
          await importConversationIntoSession(
            session.sessionId,
            cir2,
            'branch-b',
          );

        const preview = previewBranchMerge(
          s2,
          'branch-b',
          'branch-a',
        );

        expect(
          preview.requiresUserReview,
        ).toBe(true);

        expect(
          preview.conflictingDecisions.length,
        ).toBeGreaterThan(0);
      });

      it('recommends full-session transfer when incremental delta base version mismatches', async () => {
        const session = await createSession(
          'Delta Transfer',
        );

        const cir1 = await buildCir(
          'User: Hello',
          'c1',
        );

        const s2 =
          await importConversationIntoSession(
            session.sessionId,
            cir1,
          );

        const validDelta =
          await generateTransferPackage(
            s2,
            'incremental-delta',
            1,
          );

        expect(
          validDelta.recommendedFallback,
        ).toBeNull();

        expect(
          validDelta.requiredBaseVersion,
        ).toBe(1);

        expect(validDelta.prompt.length)
          .toBeGreaterThan(0);

        expect(validDelta.compilation)
          .toBeDefined();

        const mismatchedDelta =
          await generateTransferPackage(
            s2,
            'incremental-delta',
            99,
          );

        expect(
          mismatchedDelta.recommendedFallback,
        ).toBe('full-session');

        expect(
          mismatchedDelta.warnings.length,
        ).toBeGreaterThan(0);

        expect(mismatchedDelta.prompt).toBe('');

        expect(
          mismatchedDelta.compilation,
        ).toBeUndefined();
      });
    });

    describe('Uniform Transfer Prompt Privacy', () => {
      it.each(TRANSFER_MODES)(
        'redacts credentials and verifies final output integrity in %s mode',
        async (mode) => {
          const fixture =
            await buildPrivacyFixture();

          const snapshot = JSON.stringify(
            fixture.session,
          );

          const result =
            await generateTransferPackage(
              fixture.session,
              mode,
              fixture.baseVersion,
              {
                redactSecrets: true,
                destinationLimitTokens: 16000,
                reservedOutputTokens: 1000,
                overheadAllowanceTokens: 500,
              },
            );

          const compilation =
            requireCompilation(result);

          const report =
            compilation.tokenReport;

          if (!report) {
            throw new Error(
              'Missing transfer token report.',
            );
          }

          expect(
            result.recommendedFallback,
          ).toBeNull();

          expect(result.sessionVersion).toBe(
            fixture.session.version,
          );

          expect(result.prompt.length)
            .toBeGreaterThan(0);

          expect(result.prompt).not.toContain(
            fixture.titleSecret,
          );

          expect(result.prompt).not.toContain(
            fixture.messageSecret,
          );

          expect(result.prompt).toContain(
            '[REDACTED_API_KEY]',
          );

          expect(
            compilation.privacyApplied,
          ).toBe(true);

          expect(
            compilation.redactionCount,
          ).toBeGreaterThan(0);

          // Verify metadata against the actual
          // final redacted prompt.
          expect(
            compilation.characterCount,
          ).toBe(result.prompt.length);

          expect(report.characterCount).toBe(
            result.prompt.length,
          );

          const actualTokens = countLocalTokens(
            result.prompt,
          );

          expect(
            compilation.tokenEstimate,
          ).toBe(actualTokens);

          expect(
            report.estimatedTokenCount,
          ).toBe(actualTokens);

          expect(
            compilation.contentIntegrityHash,
          ).toBe(
            await computeContentHash(
              result.prompt,
            ),
          );

          expect(
            compilation.availablePromptBudgetTokens,
          ).toBe(14500);

          expect(
            report.availablePromptBudgetTokens,
          ).toBe(14500);

          expect(
            compilation.oversized,
          ).toBe(false);

          expect(report.oversized).toBe(false);

          expect(actualTokens)
            .toBeLessThanOrEqual(14500);

          // A reconstructed session is not proof
          // of complete original source capture.
          expect(result.prompt).toContain(
            'Completeness Verified: false',
          );

          // Redaction must not modify local data.
          expect(
            JSON.stringify(fixture.session),
          ).toBe(snapshot);

          const storedSession =
            await getSession(
              fixture.session.sessionId,
            );

          expect(storedSession).toEqual(
            fixture.session,
          );

          // Explicitly disabling redaction must
          // preserve the original credential.
          const raw =
            await generateTransferPackage(
              fixture.session,
              mode,
              fixture.baseVersion,
              {
                redactSecrets: false,
                destinationLimitTokens: 16000,
                reservedOutputTokens: 1000,
                overheadAllowanceTokens: 500,
              },
            );

          const rawCompilation =
            requireCompilation(raw);

          expect(raw.prompt).toContain(
            fixture.titleSecret,
          );

          if (mode !== 'checkpoint') {
            expect(raw.prompt).toContain(
              fixture.messageSecret,
            );
          }

          expect(
            rawCompilation.privacyApplied,
          ).toBe(false);

          expect(
            rawCompilation.redactionCount,
          ).toBe(0);

          expect(
            rawCompilation.contentIntegrityHash,
          ).not.toBe(
            compilation.contentIntegrityHash,
          );

          expect(
            rawCompilation.contentIntegrityHash,
          ).toBe(
            await computeContentHash(raw.prompt),
          );

          expect(
            JSON.stringify(fixture.session),
          ).toBe(snapshot);
        },
      );
    });

    describe('Transfer Budget Enforcement', () => {
      it.each(TRANSFER_MODES)(
        'reports oversized output without silently removing requested content in %s mode',
        async (mode) => {
          const fixture =
            await buildPrivacyFixture();

          const result =
            await generateTransferPackage(
              fixture.session,
              mode,
              fixture.baseVersion,
              {
                redactSecrets: true,
                destinationLimitTokens: 32,
                reservedOutputTokens: 8,
                overheadAllowanceTokens: 8,
              },
            );

          const compilation =
            requireCompilation(result);

          expect(
            compilation.availablePromptBudgetTokens,
          ).toBe(16);

          expect(
            compilation.tokenReport
              ?.availablePromptBudgetTokens,
          ).toBe(16);

          expect(
            compilation.oversized,
          ).toBe(true);

          expect(
            compilation.tokenReport?.oversized,
          ).toBe(true);

          expect(
            compilation.tokenEstimate,
          ).toBeGreaterThan(16);

          expect(
            compilation.tokenEstimate,
          ).toBe(
            countLocalTokens(result.prompt),
          );

          expect(result.warnings).toContain(
            'Complete context exceeds the configured budget.',
          );

          expect(result.prompt).not.toContain(
            fixture.titleSecret,
          );

          const roomyResult =
            await generateTransferPackage(
              fixture.session,
              mode,
              fixture.baseVersion,
              {
                redactSecrets: true,
                destinationLimitTokens: 16000,
                reservedOutputTokens: 1000,
              },
            );

          const roomyCompilation =
            requireCompilation(roomyResult);

          // A small budget must not silently
          // truncate a full, delta or checkpoint
          // transfer's requested content.
          expect(
            compilation.includedMessageIds,
          ).toEqual(
            roomyCompilation.includedMessageIds,
          );

          expect(
            compilation.includedSections,
          ).toEqual(
            roomyCompilation.includedSections,
          );

          expect(result.prompt).toBe(
            roomyResult.prompt,
          );
        },
      );

      it('rejects impossible destination token budgets', async () => {
        const session = await createSession(
          'Invalid Budget',
        );

        await expect(
          generateTransferPackage(
            session,
            'full-session',
            undefined,
            {
              destinationLimitTokens: 100,
              reservedOutputTokens: 80,
              overheadAllowanceTokens: 20,
            },
          ),
        ).rejects.toThrow(
          'Impossible token budget',
        );
      });
    });

    describe('Transfer Inclusion and Omission Metadata', () => {
      it('preserves the complete session transcript in full-session mode', async () => {
        const fixture =
          await buildPrivacyFixture();

        const result =
          await generateTransferPackage(
            fixture.session,
            'full-session',
          );

        const compilation =
          requireCompilation(result);

        const expectedIds =
          fixture.session.messages.map(
            (message) => message.id,
          );

        expect(
          compilation.includedMessageIds,
        ).toEqual(expectedIds);

        expect(
          compilation.omittedMessageIds,
        ).toEqual([]);

        expect(
          compilation.includedSections,
        ).toEqual(ALL_CRP_SECTIONS);

        expect(
          compilation.omittedSections,
        ).toEqual([]);

        // Session transfer privacy defaults
        // to enabled.
        expect(
          compilation.privacyApplied,
        ).toBe(true);

        expect(result.prompt).not.toContain(
          fixture.titleSecret,
        );

        expect(result.prompt).not.toContain(
          fixture.messageSecret,
        );
      });

      it('includes only changed transcript messages in incremental-delta mode', async () => {
        const fixture =
          await buildPrivacyFixture();

        const result =
          await generateTransferPackage(
            fixture.session,
            'incremental-delta',
            fixture.baseVersion,
          );

        const compilation =
          requireCompilation(result);

        const delta = result.delta;

        if (!delta) {
          throw new Error(
            'Expected a valid session delta.',
          );
        }

        const changedIds = new Set([
          ...delta.addedMessageIds,
          ...delta.updatedMessageIds,
        ]);

        const expectedIds =
          fixture.session.messages
            .filter(
              (message) =>
                changedIds.has(message.id),
            )
            .map(
              (message) => message.id,
            );

        expect(expectedIds).toHaveLength(2);

        expect(
          compilation.includedMessageIds,
        ).toEqual(expectedIds);

        expect(
          compilation.omittedMessageIds,
        ).toEqual([]);

        for (const id of
          fixture.originalMessageIds) {
          expect(
            compilation.includedMessageIds,
          ).not.toContain(id);
        }

        expect(result.requiredBaseVersion)
          .toBe(fixture.baseVersion);

        expect(delta.targetSessionVersion)
          .toBe(fixture.session.version);
      });

      it('reports intentionally omitted transcript messages in checkpoint mode', async () => {
        const fixture =
          await buildPrivacyFixture();

        const result =
          await generateTransferPackage(
            fixture.session,
            'checkpoint',
          );

        const compilation =
          requireCompilation(result);

        expect(
          compilation.includedMessageIds,
        ).toEqual([]);

        expect(
          compilation.mandatoryMessageIds,
        ).toEqual([]);

        expect(
          compilation.omittedMessageIds,
        ).toEqual(
          fixture.session.messages.map(
            (message) => message.id,
          ),
        );

        expect(
          compilation.includedSections,
        ).toEqual([
          'A', 'B', 'C', 'F', 'G',
          'H', 'I', 'M', 'N',
        ]);

        expect(
          compilation.omittedSections,
        ).toEqual([
          'D', 'E', 'J', 'K', 'L',
        ]);

        expect(result.prompt).not.toContain(
          '## [L] Original Conversation Transcript',
        );

        expect(result.prompt).toContain(
          '## [M] Continuation Checkpoint',
        );
      });

      it.each(TRANSFER_MODES)(
        'excludes behavioral sections when requested in %s mode',
        async (mode) => {
          const fixture =
            await buildPrivacyFixture();

          const result =
            await generateTransferPackage(
              fixture.session,
              mode,
              fixture.baseVersion,
              {
                excludeBehavioralContext: true,
              },
            );

          const compilation =
            requireCompilation(result);

          expect(
            compilation.includedSections,
          ).not.toContain('D');

          expect(
            compilation.includedSections,
          ).not.toContain('E');

          expect(
            compilation.omittedSections,
          ).toContain('D');

          expect(
            compilation.omittedSections,
          ).toContain('E');

          expect(
            new Set([
              ...compilation.includedSections,
              ...(compilation.omittedSections ?? []),
            ]),
          ).toEqual(
            new Set(ALL_CRP_SECTIONS),
          );
        },
      );
    });

    describe('Delta Compatibility Safety', () => {
      it('rejects incremental transfer when the destination base version is unknown', async () => {
        const fixture =
          await buildPrivacyFixture();

        const result =
          await generateTransferPackage(
            fixture.session,
            'incremental-delta',
          );

        expect(
          result.recommendedFallback,
        ).toBe('full-session');

        expect(result.prompt).toBe('');

        expect(result.compilation)
          .toBeUndefined();

        expect(result.requiredBaseVersion)
          .toBe(fixture.baseVersion);

        expect(result.warnings.length)
          .toBeGreaterThan(0);
      });

      it('rejects a stale delta whose target version does not match the session', async () => {
        const fixture =
          await buildPrivacyFixture();

        const staleSession = {
          ...fixture.session,
          version: fixture.session.version + 1,
        };

        const result =
          await generateTransferPackage(
            staleSession,
            'incremental-delta',
            fixture.baseVersion,
          );

        expect(
          result.recommendedFallback,
        ).toBe('full-session');

        expect(result.prompt).toBe('');

        expect(result.compilation)
          .toBeUndefined();

        expect(result.warnings.length)
          .toBeGreaterThan(0);
      });

      it('rejects incremental transfer when no session delta exists', async () => {
        const session = await createSession(
          'Empty Delta History',
        );

        const result =
          await generateTransferPackage(
            session,
            'incremental-delta',
            session.version,
          );

        expect(
          result.recommendedFallback,
        ).toBe('full-session');

        expect(result.prompt).toBe('');

        expect(result.delta).toBeNull();

        expect(result.requiredBaseVersion)
          .toBeNull();

        expect(result.compilation)
          .toBeUndefined();

        expect(result.warnings.length)
          .toBeGreaterThan(0);
      });
    });
  },
);
