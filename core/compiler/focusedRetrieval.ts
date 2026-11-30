
import type { ContextEvidence, Message } from '../../types/cir';
import type { ContextCompilerInput } from '../../types/compiler';

const BM25_K1 = 1.2;
const BM25_B = 0.75;

const MAX_LEXICAL_SCORE = 8;
const MAX_RECENCY_SCORE = 3;

const STOP_WORDS = new Set([
    'a',
    'an',
    'the',
    'is',
    'are',
    'was',
    'were',
    'be',
    'been',
    'being',
    'of',
    'to',
    'in',
    'on',
    'at',
    'for',
    'from',
    'with',
    'as',
    'by',
    'and',
    'or',
    'but',
    'it',
    'this',
    'that',
    'these',
    'those',
    'i',
    'you',
    'we',
    'they',
    'he',
    'she',
    'my',
    'your',
    'our',
    'their',
    'me',
    'us',
    'them',
    'do',
    'does',
    'did',
    'can',
    'could',
    'would',
    'should',
    'will',
    'shall',
    'have',
    'has',
    'had',
    'what',
    'which',
    'who',
    'how',
    'when',
    'where',
    'please',
]);

export type RetrievalEvidenceKind =
    | 'confirmed-decision'
    | 'conflicted-decision'
    | 'correction'
    | 'requirement'
    | 'constraint'
    | 'objective'
    | 'task'
    | 'negative-memory'
    | 'error'
    | 'technical-artifact'
    | 'behavioral-preference'
    | 'reference'
    | 'checkpoint';

const EVIDENCE_WEIGHTS: Record<RetrievalEvidenceKind, number> = {
    'confirmed-decision': 12,
    'conflicted-decision': 12,
    correction: 12,
    requirement: 10,
    constraint: 11,
    objective: 9,
    task: 10,
    'negative-memory': 11,
    error: 10,
    'technical-artifact': 5,
    'behavioral-preference': 5,
    reference: 7,
    checkpoint: 9,
};

export interface RankedFocusedMessage {
    message: Message;
    index: number;

    bm25Score: number;
    lexicalScore: number;
    evidenceScore: number;
    recencyScore: number;

    score: number;

    matchedTerms: string[];
    evidenceKinds: RetrievalEvidenceKind[];
    hasImportantEvidence: boolean;
}

interface IndexedMessage {
    message: Message;
    index: number;
    documentLength: number;
    termFrequencies: Map<string, number>;
}

/**
 * Returns the active version of a conversation message.
 */
export function getActiveMessageText(
    message: Message,
): string {
    const version =
        message.versions.find(
            (item) =>
                item.versionId === message.activeVersionId,
        ) ?? message.versions[0];

    return version?.normalizedText ?? '';
}

/**
 * Unicode-aware lexical tokenization.
 *
 * Preserves numbers, technical identifiers and
 * multilingual words.
 *
 * This is retrieval tokenization, not LLM token counting.
 */
export function tokenizeRetrievalText(
    text: string,
): string[] {
    const normalized = text
        .normalize('NFKC')
        .toLowerCase();

    const tokens =
        normalized.match(/[\p{L}\p{M}\p{N}_]+/gu) ?? [];

    return tokens.filter(
        (token) => !STOP_WORDS.has(token),
    );
}

/**
 * Builds a weighted query using the current request,
 * latest user instruction and session checkpoint.
 *
 * Explicit user requests receive the highest weight.
 */
function buildQueryWeights(
    input: ContextCompilerInput,
): Map<string, number> {
    const queryWeights = new Map<string, number>();

    const addQuery = (
        text: string,
        weight: number,
    ): void => {
        const terms = new Set(
            tokenizeRetrievalText(text),
        );

        for (const term of terms) {
            const existing = queryWeights.get(term) ?? 0;

            queryWeights.set(
                term,
                Math.max(existing, weight),
            );
        }
    };

    const latestUserMessage = [
        ...input.conversation.messages,
    ]
        .reverse()
        .find((message) => message.role === 'user');

    addQuery(input.nextUserRequest ?? '', 3);

    if (latestUserMessage) {
        addQuery(
            getActiveMessageText(latestUserMessage),
            2,
        );
    }

    addQuery(
        input.checkpoint.currentObjective ?? '',
        1,
    );

    addQuery(
        input.checkpoint.suggestedContinuationPoint ?? '',
        1,
    );

    return queryWeights;
}

/**
 * Maps messages to their existing context evidence.
 *
 * No decisions, tasks or errors are invented here.
 * This function consumes the existing extraction results.
 */
export function collectRetrievalEvidence(
    input: ContextCompilerInput,
): Map<string, Set<RetrievalEvidenceKind>> {
    const result = new Map<
        string,
        Set<RetrievalEvidenceKind>
    >();

    const add = (
        messageId: string,
        kind: RetrievalEvidenceKind,
    ): void => {
        const existing =
            result.get(messageId) ??
            new Set<RetrievalEvidenceKind>();

        existing.add(kind);
        result.set(messageId, existing);
    };

    const addEvidence = (
        evidence: readonly ContextEvidence[],
        kind: RetrievalEvidenceKind,
    ): void => {
        for (const item of evidence) {
            add(item.sourceMessageId, kind);
        }
    };

    for (const decision of input.decisionLedger) {
        if (
            decision.status !== 'confirmed' &&
            decision.status !== 'conflicted'
        ) {
            continue;
        }

        const kind: RetrievalEvidenceKind =
            decision.status === 'confirmed'
                ? 'confirmed-decision'
                : 'conflicted-decision';

        for (const id of decision.supportingMessageIds) {
            add(id, kind);
        }

        addEvidence(decision.evidence, kind);
    }

    for (const correction of
        input.contextDna.contextDna.corrections) {
        addEvidence(
            correction.evidence,
            'correction',
        );
    }

    for (const requirement of
        input.contextDna.requirements) {
        addEvidence(
            requirement.evidence,
            'requirement',
        );
    }

    for (const constraint of
        input.contextDna.constraints) {
        addEvidence(
            constraint.evidence,
            'constraint',
        );
    }

    for (const objective of
        input.contextDna.objectives) {
        addEvidence(
            objective.evidence,
            'objective',
        );
    }

    for (const task of
        input.contextDna.contextDna.tasks) {
        addEvidence(task.evidence, 'task');
    }

    for (const candidate of
        input.contextDna.candidates) {
        if (candidate.dimension === 'task') {
            addEvidence(candidate.evidence, 'task');
        }
    }

    for (const record of
        input.negativeMemory.records) {
        for (const id of record.supportingMessageIds) {
            add(id, 'negative-memory');
        }

        addEvidence(
            record.evidence,
            'negative-memory',
        );
    }

    for (const artifact of
        input.technicalIndex.items) {
        const kind: RetrievalEvidenceKind =
            artifact.category === 'error-message' ||
                artifact.category === 'troubleshooting-attempt'
                ? 'error'
                : 'technical-artifact';

        add(artifact.sourceMessageId, kind);
    }

    for (const event of input.timeline.entries) {
        if (
            event.eventType === 'error-encountered' ||
            event.eventType === 'solution-attempted'
        ) {
            add(event.sourceMessageId, 'error');
        }

        if (
            event.eventType === 'task-started' ||
            event.eventType === 'task-completed'
        ) {
            add(event.sourceMessageId, 'task');
        }

        if (event.eventType === 'correction-made') {
            add(event.sourceMessageId, 'correction');
        }
    }

    if (
        !input.privacyOptions?.excludeBehavioralContext
    ) {
        for (const preference of
            input.behavioralFingerprint.preferences) {
            addEvidence(
                preference.evidence,
                'behavioral-preference',
            );
        }
    }

    for (const reference of
        input.referenceIndex.entries) {
        add(reference.sourceMessageId, 'reference');

        for (const candidate of reference.candidates) {
            add(candidate.sourceMessageId, 'reference');
        }
    }

    for (const id of
        input.checkpoint.latestRelevantMessageIds) {
        add(id, 'checkpoint');
    }

    addEvidence(
        input.checkpoint.evidence,
        'checkpoint',
    );

    return result;
}

/**
 * Builds the BM25 document index.
 *
 * Each conversation message is treated as a document.
 * Only query-relevant term frequencies are stored.
 */
function buildMessageIndex(
    messages: readonly Message[],
    queryWeights: ReadonlyMap<string, number>,
): IndexedMessage[] {
    return messages.map((message, index) => {
        const tokens = tokenizeRetrievalText(
            getActiveMessageText(message),
        );

        const termFrequencies =
            new Map<string, number>();

        for (const token of tokens) {
            if (!queryWeights.has(token)) {
                continue;
            }

            termFrequencies.set(
                token,
                (termFrequencies.get(token) ?? 0) + 1,
            );
        }

        return {
            message,
            index,
            documentLength: tokens.length,
            termFrequencies,
        };
    });
}

/**
 * Calculates document frequency for each query term.
 */
function calculateDocumentFrequencies(
    documents: readonly IndexedMessage[],
): Map<string, number> {
    const frequencies = new Map<string, number>();

    for (const document of documents) {
        for (const term of
            document.termFrequencies.keys()) {
            frequencies.set(
                term,
                (frequencies.get(term) ?? 0) + 1,
            );
        }
    }

    return frequencies;
}

/**
 * BM25 inverse document frequency.
 *
 * Rare terms receive higher importance than terms
 * appearing in nearly every conversation message.
 */
function calculateIDF(
    documentCount: number,
    documentFrequency: number,
): number {
    return Math.log(
        1 +
        (documentCount - documentFrequency + 0.5) /
        (documentFrequency + 0.5),
    );
}

/**
 * Calculates the BM25 relevance of a message.
 */
function calculateBM25Score(
    document: IndexedMessage,
    queryWeights: ReadonlyMap<string, number>,
    documentFrequencies: ReadonlyMap<string, number>,
    documentCount: number,
    averageDocumentLength: number,
): number {
    let score = 0;

    for (const [term, frequency] of
        document.termFrequencies) {
        const documentFrequency =
            documentFrequencies.get(term) ?? 0;

        const queryWeight =
            queryWeights.get(term) ?? 1;

        const idf = calculateIDF(
            documentCount,
            documentFrequency,
        );

        const lengthNormalization =
            1 -
            BM25_B +
            BM25_B *
            (document.documentLength /
                averageDocumentLength);

        const numerator =
            frequency * (BM25_K1 + 1);

        const denominator =
            frequency +
            BM25_K1 * lengthNormalization;

        score +=
            queryWeight *
            idf *
            (numerator / denominator);
    }

    return score;
}

/**
 * Uses the strongest evidence weight plus a bounded
 * bonus for multiple distinct evidence categories.
 *
 * Repeated evidence of the same kind does not inflate
 * a message's importance.
 */
function calculateEvidenceScore(
    evidenceKinds: readonly RetrievalEvidenceKind[],
): number {
    if (evidenceKinds.length === 0) {
        return 0;
    }

    const strongestWeight = Math.max(
        ...evidenceKinds.map(
            (kind) => EVIDENCE_WEIGHTS[kind],
        ),
    );

    const additionalEvidenceBonus = Math.min(
        2,
        (evidenceKinds.length - 1) * 0.5,
    );

    return (
        strongestWeight +
        additionalEvidenceBonus
    );
}

/**
 * Ranks conversation messages using:
 *
 * 1. BM25 lexical relevance.
 * 2. Evidence-backed importance.
 * 3. Conversation recency.
 *
 * This function does not remove messages or enforce
 * token budgets. Those responsibilities remain
 * inside the context compiler.
 */
export function rankFocusedMessages(
    input: ContextCompilerInput,
): RankedFocusedMessage[] {
    const messages = input.conversation.messages;

    if (messages.length === 0) {
        return [];
    }

    const queryWeights = buildQueryWeights(input);

    const evidenceMap =
        collectRetrievalEvidence(input);

    const documents = buildMessageIndex(
        messages,
        queryWeights,
    );

    const documentFrequencies =
        calculateDocumentFrequencies(documents);

    const totalDocumentLength = documents.reduce(
        (sum, document) =>
            sum + document.documentLength,
        0,
    );

    const averageDocumentLength = Math.max(
        1,
        totalDocumentLength / documents.length,
    );

    const scoredDocuments = documents.map(
        (document) => ({
            document,
            bm25Score: calculateBM25Score(
                document,
                queryWeights,
                documentFrequencies,
                documents.length,
                averageDocumentLength,
            ),
        }),
    );

    const highestBM25Score = scoredDocuments.reduce(
        (highest, item) =>
            Math.max(highest, item.bm25Score),
        0,
    );

    const ranked = scoredDocuments.map(
        ({ document, bm25Score }) => {
            const evidenceKinds = [
                ...(evidenceMap.get(
                    document.message.id,
                ) ?? []),
            ].sort();

            const lexicalScore =
                highestBM25Score > 0
                    ? (bm25Score / highestBM25Score) *
                    MAX_LEXICAL_SCORE
                    : 0;

            const evidenceScore =
                calculateEvidenceScore(evidenceKinds);

            const recencyScore =
                (document.index /
                    Math.max(1, messages.length - 1)) *
                MAX_RECENCY_SCORE;

            const score =
                lexicalScore +
                evidenceScore +
                recencyScore;

            return {
                message: document.message,
                index: document.index,

                bm25Score,
                lexicalScore,
                evidenceScore,
                recencyScore,

                score,

                matchedTerms: [
                    ...document.termFrequencies.keys(),
                ].sort(),

                evidenceKinds,

                hasImportantEvidence:
                    evidenceKinds.length > 0,
            };
        },
    );

    // Highest relevance first.
    // Equal scores are resolved by conversation recency.
    return ranked.sort(
        (a, b) =>
            b.score - a.score ||
            b.index - a.index,
    );
}
