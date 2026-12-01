import type { Conversation } from '../../types/cir';
import type { ResponseStyleBlueprint, VerbatimExamplePair } from '../../types/behavior';
import { createEvidence, isExplicitConfirmation } from '../context-dna/textAnalysis';
import { deriveLogicalIdSync } from '../identity/deterministicId';

const CORRECTION_FOLLOWUP_PATTERN =
  /\b(no,|not like that|instead|too long|too short|too complex|simpler|fix|wrong|actually)\b/i;

export function buildResponseStyleBlueprint(conversation: Conversation): ResponseStyleBlueprint {
  const generatedAt = new Date().toISOString();
  const observedFormatting = new Set<string>();
  const requestedPatterns = new Set<string>();
  const representativePairs: VerbatimExamplePair[] = [];
  const acceptedExamples: VerbatimExamplePair[] = [];
  const correctedExamples: VerbatimExamplePair[] = [];
  const improvementInstructions: string[] = [];

  const messages = conversation.messages;

  for (let i = 0; i < messages.length - 1; i++) {
    const current = messages[i];
    const next = messages[i + 1];
    if (!current || !next || current.role !== 'user' || next.role !== 'assistant') {
      continue;
    }

    const userVersion =
      current.versions.find((v) => v.versionId === current.activeVersionId) ?? current.versions[0];
    const assistantVersion =
      next.versions.find((v) => v.versionId === next.activeVersionId) ?? next.versions[0];
    if (!userVersion || !assistantVersion) {
      continue;
    }

    if (assistantVersion.blocks.some((b) => b.type === 'code')) {
      observedFormatting.add('fenced-code-blocks');
    }
    if (/^\|.+\|/m.test(assistantVersion.normalizedText)) {
      observedFormatting.add('markdown-tables');
    }
    if (/^[-*]\s+/m.test(assistantVersion.normalizedText)) {
      observedFormatting.add('bullet-lists');
    }

    const followUp = messages[i + 2];
    const followUpVersion = followUp
      ? (followUp.versions.find((v) => v.versionId === followUp.activeVersionId) ??
        followUp.versions[0])
      : undefined;

    const acceptanceEvidenced =
      followUp?.role === 'user' &&
      followUpVersion !== undefined &&
      isExplicitConfirmation(followUpVersion.normalizedText) &&
      !CORRECTION_FOLLOWUP_PATTERN.test(followUpVersion.normalizedText);

    const isCorrected =
      followUp?.role === 'user' &&
      followUpVersion !== undefined &&
      CORRECTION_FOLLOWUP_PATTERN.test(followUpVersion.normalizedText);

    const pair: VerbatimExamplePair = {
      id: deriveLogicalIdSync('ex', {
        conversationId: conversation.id,
        userMessageId: current.id,
        assistantMessageId: next.id,
      }),
      userMessageId: current.id,
      assistantMessageId: next.id,
      userText: userVersion.normalizedText,
      assistantText: assistantVersion.normalizedText,
      acceptanceEvidenced,
      correctionInstruction: isCorrected ? followUpVersion.normalizedText : null,
      evidence: [
        createEvidence({
          conversationId: conversation.id,
          message: next,
          supportingText: assistantVersion.normalizedText.slice(0, 200),
          extractionMethod: 'direct-capture',
          assertionStatus: acceptanceEvidenced ? 'confirmed-by-user' : 'suggested-by-assistant',
        }),
      ],
    };

    representativePairs.push(pair);
    if (acceptanceEvidenced) {
      acceptedExamples.push(pair);
    }
    if (isCorrected) {
      correctedExamples.push(pair);
      improvementInstructions.push(followUpVersion.normalizedText);
    }
  }

  return {
    conversationId: conversation.id,
    generatedAt,
    observedFormatting: [...observedFormatting],
    requestedPatterns: [...requestedPatterns],
    representativePairs,
    acceptedExamples,
    correctedExamples,
    improvementInstructions,
  };
}
