
import { describe, expect, it } from 'vitest';

import { analyzeBehaviorAndNegativeMemory } from '../../core/behavior/behaviorEngine';
import { captureConversation } from '../../core/capture/captureEngine';
import { extractContextDNA } from '../../core/context-dna/contextDnaEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { buildSessionStateAndCheckpoint } from '../../core/session-state/sessionStateEngine';

import {
    collectRetrievalEvidence,
    getActiveMessageText,
    rankFocusedMessages,
    tokenizeRetrievalText,
} from '../../core/compiler/focusedRetrieval';

import type { ContextCompilerInput } from '../../types/compiler';

async function buildRetrievalInput(
    transcript: string,
    nextUserRequest = '',
): Promise<ContextCompilerInput> {
    const captured = captureConversation({
        rawContent: transcript,
    });

    if (!captured.ok) {
        throw new Error('Failed to capture transcript');
    }

    const cir = await convertCapturedConversationToCIR(
        captured.conversation,
    );

    const dna = extractContextDNA(cir);

    const behavior = analyzeBehaviorAndNegativeMemory(cir);

    const session = buildSessionStateAndCheckpoint(
        cir,
        dna,
        behavior.negativeMemory,
    );

    return {
        conversation: cir,
        contextDna: dna,
        behavioralFingerprint: behavior.fingerprint,
        styleBlueprint: behavior.styleBlueprint,
        negativeMemory: behavior.negativeMemory,
        decisionLedger: dna.decisionLedger,
        technicalIndex: dna.technicalIndex,
        timeline: session.timeline,
        referenceIndex: session.referenceIndex,

        checkpoint: {
            ...session.checkpoint,
            currentObjective: null,
            suggestedContinuationPoint: null,
        },

        integrityReport: cir.integrityReport,
        nextUserRequest,
        mode: 'focused-continuity',
    };
}

function getRankedMessage(
    input: ContextCompilerInput,
    index: number,
) {
    const ranked = rankFocusedMessages(input);

    const result = ranked.find(
        (item) => item.index === index,
    );

    if (!result) {
        throw new Error(
            `Missing ranked message at index ${String(index)}`,
        );
    }

    return result;
}

describe('BM25 Focused Context Retrieval', () => {
    describe('Retrieval Tokenization', () => {
        it('normalizes Unicode and preserves technical and multilingual terms', () => {
            const tokens = tokenizeRetrievalText(
                'The ＡＰＩ React useEffect user_id 401 नमस्कार 中文',
            );

            expect(tokens).toEqual([
                'api',
                'react',
                'useeffect',
                'user_id',
                '401',
                'नमस्कार',
                '中文',
            ]);

            expect(tokens).not.toContain('the');

            expect(
                tokenizeRetrievalText('the and is'),
            ).toEqual([]);

            expect(
                tokenizeRetrievalText(''),
            ).toEqual([]);
        });
    });

    describe('BM25 Lexical Relevance', () => {
        it('prioritizes rare query terms over common terms', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: oauth detail',
                    'Assistant: cache detail',
                    'User: cache configuration',
                    'Assistant: cache implementation',
                    'User: oauth cache',
                ].join('\n'),
                'oauth cache',
            );

            const rare = getRankedMessage(input, 0);
            const common = getRankedMessage(input, 1);

            expect(rare.matchedTerms).toContain('oauth');
            expect(common.matchedTerms).toContain('cache');

            expect(rare.bm25Score).toBeGreaterThan(
                common.bm25Score,
            );
        });

        it('normalizes scores according to document length', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: authentication',
                    'Assistant: authentication ' +
                    'orchard meadow lantern pebble '.repeat(50),
                    'User: authentication',
                ].join('\n'),
                'authentication',
            );

            const shortMessage = getRankedMessage(input, 0);
            const longMessage = getRankedMessage(input, 1);

            expect(shortMessage.bm25Score).toBeGreaterThan(
                longMessage.bm25Score,
            );
        });

        it('applies diminishing returns to repeated query terms', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: oauth apple mango pear',
                    'Assistant: oauth oauth mango pear',
                    'User: oauth oauth oauth pear',
                    'Assistant: unrelated information',
                    'User: oauth',
                ].join('\n'),
                'oauth',
            );

            const once = getRankedMessage(input, 0);
            const twice = getRankedMessage(input, 1);
            const thrice = getRankedMessage(input, 2);

            expect(twice.bm25Score).toBeGreaterThan(
                once.bm25Score,
            );

            expect(thrice.bm25Score).toBeGreaterThan(
                twice.bm25Score,
            );

            const firstGain =
                twice.bm25Score - once.bm25Score;

            const secondGain =
                thrice.bm25Score - twice.bm25Score;

            expect(firstGain).toBeGreaterThan(
                secondGain,
            );
        });

        it('weights explicit next requests above latest user message terms', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: oauth note',
                    'Assistant: cache note',
                    'User: oauth clue',
                    'Assistant: unrelated information',
                    'User: cache',
                ].join('\n'),
                'oauth',
            );

            const explicitRequestMatch =
                getRankedMessage(input, 0);

            const latestUserMatch =
                getRankedMessage(input, 1);

            expect(
                explicitRequestMatch.bm25Score,
            ).toBeGreaterThan(
                latestUserMatch.bm25Score,
            );
        });

        it('returns an empty ranking for a conversation without messages', async () => {
            const input = await buildRetrievalInput(
                'User: Hello.',
            );

            const emptyInput: ContextCompilerInput = {
                ...input,
                conversation: {
                    ...input.conversation,
                    messages: [],
                },
            };

            expect(
                rankFocusedMessages(emptyInput),
            ).toEqual([]);
        });

        it('handles empty lexical queries without invalid scores', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: orchard meadow',
                    'Assistant: lantern pebble',
                    'User: the and is',
                ].join('\n'),
            );

            const ranked = rankFocusedMessages(input);

            expect(ranked).toHaveLength(
                input.conversation.messages.length,
            );

            for (const item of ranked) {
                expect(item.bm25Score).toBe(0);
                expect(item.lexicalScore).toBe(0);
                expect(item.matchedTerms).toEqual([]);

                expect(
                    Number.isFinite(item.score),
                ).toBe(true);
            }
        });

        it('retrieves only the active version of an edited message', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: obsolete',
                    'Assistant: historical response',
                    'User: current obsolete',
                ].join('\n'),
                'current obsolete',
            );

            const message = input.conversation.messages[0];
            const originalVersion = message?.versions[0];

            if (!message || !originalVersion) {
                throw new Error('Missing original message version');
            }

            const editedVersion = {
                ...originalVersion,
                versionId: 'retrieval-test-edited-version',
                versionIndex: originalVersion.versionIndex + 1,
                normalizedText: 'current',
                isEdited: true,
                supersedesVersionId: originalVersion.versionId,
            };

            message.versions.push(editedVersion);
            message.activeVersionId = editedVersion.versionId;

            expect(
                getActiveMessageText(message),
            ).toBe('current');

            const ranked = getRankedMessage(input, 0);

            expect(ranked.matchedTerms).toContain('current');
            expect(ranked.matchedTerms).not.toContain('obsolete');
        });
    });

    describe('Evidence-Based Retrieval', () => {
        it('assigns strong evidence weighting to confirmed user decisions', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: We will use React.',
                    'Assistant: React is selected.',
                    'User: Continue with authentication.',
                ].join('\n'),
            );

            const ranked = getRankedMessage(input, 0);

            expect(ranked.evidenceKinds).toContain(
                'confirmed-decision',
            );

            expect(ranked.hasImportantEvidence).toBe(true);

            expect(ranked.evidenceScore).toBeGreaterThanOrEqual(
                12,
            );

            expect(ranked.evidenceScore).toBeLessThanOrEqual(
                14,
            );
        });

        it('collects task and error evidence without inflating repeated categories', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: We will use React.',
                    'Assistant: React is selected.',
                    'User: Continue.',
                ].join('\n'),
            );

            const decision = input.decisionLedger.find(
                (item) => item.status === 'confirmed',
            );

            const evidence = decision?.evidence[0];

            if (!evidence) {
                throw new Error('Missing fixture evidence');
            }

            input.timeline.entries.push(
                {
                    id: 'test-task-event',
                    orderIndex: 100,
                    messageOrderIndex: 0,
                    timestamp: null,
                    eventType: 'task-started',
                    summary: 'Fixture task',
                    sourceMessageId: evidence.sourceMessageId,
                    evidence,
                },
                {
                    id: 'test-error-event',
                    orderIndex: 101,
                    messageOrderIndex: 0,
                    timestamp: null,
                    eventType: 'error-encountered',
                    summary: 'Fixture error',
                    sourceMessageId: evidence.sourceMessageId,
                    evidence,
                },
            );

            const evidenceMap =
                collectRetrievalEvidence(input);

            const kinds = evidenceMap.get(
                evidence.sourceMessageId,
            );

            expect(kinds?.has('task')).toBe(true);
            expect(kinds?.has('error')).toBe(true);

            const before = getRankedMessage(input, 0);

            const lastEvent =
                input.timeline.entries[
                input.timeline.entries.length - 1
                ];

            if (!lastEvent) {
                throw new Error('Missing fixture event');
            }

            input.timeline.entries.push({
                ...lastEvent,
                id: 'test-repeated-error-event',
                orderIndex: 102,
            });

            const after = getRankedMessage(input, 0);

            expect(after.evidenceScore).toBe(
                before.evidenceScore,
            );

            expect(after.evidenceKinds).toEqual(
                before.evidenceKinds,
            );
        });

        it('does not apply behavioral preference weighting when privacy excludes it', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: We will use React.',
                    'Assistant: React is selected.',
                    'User: Continue.',
                ].join('\n'),
            );

            const decision = input.decisionLedger.find(
                (item) => item.status === 'confirmed',
            );

            const evidence = decision?.evidence[0];

            if (!evidence) {
                throw new Error('Missing fixture evidence');
            }

            input.behavioralFingerprint.preferences.push({
                id: 'test-behavior-preference',
                dimension: 'response-length',
                value: 'concise',
                scope: 'conversation-specific',
                frequency: 1,
                assertionStatus: 'confirmed-by-user',
                confidence: 1,
                evidence: [evidence],
            });

            const normalEvidence =
                collectRetrievalEvidence(input);

            expect(
                normalEvidence
                    .get(evidence.sourceMessageId)
                    ?.has('behavioral-preference'),
            ).toBe(true);

            const privateInput: ContextCompilerInput = {
                ...input,
                privacyOptions: {
                    excludeBehavioralContext: true,
                },
            };

            const privateEvidence =
                collectRetrievalEvidence(privateInput);

            expect(
                privateEvidence
                    .get(evidence.sourceMessageId)
                    ?.has('behavioral-preference'),
            ).toBe(false);

            expect(
                privateEvidence
                    .get(evidence.sourceMessageId)
                    ?.has('confirmed-decision'),
            ).toBe(true);
        });
    });

    describe('Deterministic Ranking', () => {
        it('returns stable rankings with finite and bounded score components', async () => {
            const input = await buildRetrievalInput(
                [
                    'User: We will use React.',
                    'Assistant: React supports authentication.',
                    'User: Explain PostgreSQL.',
                    'Assistant: PostgreSQL stores relational data.',
                    'User: Continue with React authentication.',
                ].join('\n'),
                'React authentication',
            );

            const first = rankFocusedMessages(input);
            const second = rankFocusedMessages(input);

            expect(first).toEqual(second);

            expect(first).toHaveLength(
                input.conversation.messages.length,
            );

            const messageIds = first.map(
                (item) => item.message.id,
            );

            expect(new Set(messageIds).size).toBe(
                messageIds.length,
            );

            for (const item of first) {
                expect(Number.isFinite(item.score)).toBe(true);

                expect(item.lexicalScore).toBeGreaterThanOrEqual(0);
                expect(item.lexicalScore).toBeLessThanOrEqual(8);

                expect(item.evidenceScore).toBeGreaterThanOrEqual(0);
                expect(item.evidenceScore).toBeLessThanOrEqual(14);

                expect(item.recencyScore).toBeGreaterThanOrEqual(0);
                expect(item.recencyScore).toBeLessThanOrEqual(3);

                expect(item.score).toBeCloseTo(
                    item.lexicalScore +
                    item.evidenceScore +
                    item.recencyScore,
                );
            }

            const scores = first.map(
                (item) => item.score,
            );

            expect(scores).toEqual(
                [...scores].sort((a, b) => b - a),
            );
        });
    });
});
