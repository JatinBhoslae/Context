import type { Conversation, Message } from '../../types/cir';
import type {
  BehavioralDimension,
  BehavioralFingerprint,
  BehavioralPreference,
  InteractionPatternCandidate,
  PreferenceConflict,
} from '../../types/behavior';
import { createEvidence, segmentSentences } from '../context-dna/textAnalysis';
import { deriveLogicalIdSync } from '../identity/deterministicId';

interface PreferenceRule {
  dimension: BehavioralDimension;
  value: string;
  pattern: RegExp;
}

const PREFERENCE_RULES: PreferenceRule[] = [
  {
    dimension: 'response-length',
    value: 'concise',
    pattern: /\b(concise|keep it short|brief|short answer|tl;dr)\b/i,
  },
  {
    dimension: 'response-length',
    value: 'detailed',
    pattern: /\b(in detail|detailed explanation|thorough|comprehensive)\b/i,
  },
  {
    dimension: 'code-first',
    value: 'code-first',
    pattern: /\b(show me the code|code first|just the code|implementation first)\b/i,
  },
  {
    dimension: 'step-by-step',
    value: 'step-by-step',
    pattern: /\b(step by step|step-by-step|walk me through)\b/i,
  },
  {
    dimension: 'tables',
    value: 'use-tables',
    pattern: /\b(in a table|as a table|use tables|markdown table)\b/i,
  },
  {
    dimension: 'direct-answers',
    value: 'direct',
    pattern: /\b(direct answer|get to the point|no fluff|skip the intro)\b/i,
  },
  {
    dimension: 'comparative-explanations',
    value: 'compare-options',
    pattern: /\b(compare|pros and cons|trade-?offs)\b/i,
  },
  { dimension: 'tone', value: 'formal', pattern: /\b(formal tone|professional tone)\b/i },
  { dimension: 'tone', value: 'casual', pattern: /\b(casual tone|conversational tone)\b/i },
  {
    dimension: 'technical-level',
    value: 'advanced',
    pattern: /\b(skip basics|advanced level|assume i know)\b/i,
  },
  {
    dimension: 'technical-level',
    value: 'beginner',
    pattern: /\b(explain like i'm|beginner friendly|simple terms)\b/i,
  },
  {
    dimension: 'formatting',
    value: 'bullet-points',
    pattern: /\b(bullet points|bulleted list)\b/i,
  },
  {
    dimension: 'clarification-preferences',
    value: 'ask-first',
    pattern: /\b(ask clarifying questions|ask before assuming)\b/i,
  },
];

const ALWAYS_SCOPE_PATTERN = /\b(always|every time|in general|by default|from now on)\b/i;

interface PatternRule {
  patternType: InteractionPatternCandidate['patternType'];
  description: string;
  pattern: RegExp;
}

const INTERACTION_PATTERN_RULES: PatternRule[] = [
  {
    patternType: 'requests-next-topic',
    description: 'User prompts to advance to the next topic or step',
    pattern: /^(next|continue|proceed|move on|what'?s next)\b/i,
  },
  {
    patternType: 'targeted-modification',
    description: 'User requests targeted edits without changing unrelated content',
    pattern: /\b(only change|without changing|keep the rest|just update|leave .+ untouched)\b/i,
  },
  {
    patternType: 'implementation-over-theory',
    description: 'User prefers concrete implementation over theoretical discussion',
    pattern: /\b(skip the theory|show me the code|just implement|less theory)\b/i,
  },
  {
    patternType: 'corrects-complexity',
    description: 'User corrects overly complex or over-engineered responses',
    pattern: /\b(too complex|over-?engineered|simpler|keep it simple|overkill)\b/i,
  },
  {
    patternType: 'expects-structure',
    description: 'User expects a specific output structure',
    pattern: /\b(use this format|structure it as|follow this template)\b/i,
  },
];

export function extractBehavioralFingerprint(conversation: Conversation): BehavioralFingerprint {
  const generatedAt = new Date().toISOString();
  const prefMap = new Map<string, BehavioralPreference>();
  const patternMap = new Map<string, InteractionPatternCandidate>();

  for (const message of conversation.messages) {
    if (message.role !== 'user') {
      continue;
    }

    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    for (const sentence of segmentSentences(activeVersion.normalizedText)) {
      detectPreferences(conversation.id, message, sentence, prefMap);
      detectInteractionPatterns(conversation.id, message, sentence, patternMap);
    }
  }

  const preferences = [...prefMap.values()];
  const conflicts = resolvePreferenceConflicts(preferences);

  return {
    conversationId: conversation.id,
    generatedAt,
    preferences,
    interactionPatterns: [...patternMap.values()],
    conflicts,
  };
}

function detectPreferences(
  conversationId: string,
  message: Message,
  sentence: string,
  prefMap: Map<string, BehavioralPreference>,
): void {
  if (sentence.trim().endsWith('?')) return;
  const temporary = /\b(for now|this time|this answer|this response|only today|for this question)\b/i.test(sentence);
  const isGeneral = !temporary && ALWAYS_SCOPE_PATTERN.test(sentence);

  for (const rule of PREFERENCE_RULES) {
    if (!rule.pattern.test(sentence) || /\b(?:not|never|avoid|don't|do not)\s+(?:\w+\s+){0,2}(?:concise|detailed|tables|bullet points|formal tone|casual tone)\b/i.test(sentence)) {
      continue;
    }

    const key = `${rule.dimension}::${rule.value}`;
    const existing = prefMap.get(key);
    const evidence = createEvidence({
      conversationId,
      message,
      supportingText: sentence,
      extractionMethod: 'pattern-match',
      assertionStatus: 'explicitly-stated',
    });

    if (existing) {
      existing.frequency += 1;
      existing.evidence.push(evidence);
      if (!temporary) existing.scope = 'reusable-candidate';
      // Map order represents the latest occurrence, not first insertion.
      prefMap.delete(key);
      prefMap.set(key, existing);
      existing.confidence = Math.min(0.95, existing.confidence + 0.1);
    } else {
      prefMap.set(key, {
        id: deriveLogicalIdSync('bpref', {
          conversationId,
          dimension: rule.dimension,
          value: rule.value,
        }),
        dimension: rule.dimension,
        value: rule.value,
        scope: isGeneral ? 'reusable-candidate' : 'conversation-specific',
        frequency: 1,
        assertionStatus: 'explicitly-stated',
        confidence: isGeneral ? 0.85 : 0.7,
        evidence: [evidence],
      });
    }
  }
}

function detectInteractionPatterns(
  conversationId: string,
  message: Message,
  sentence: string,
  patternMap: Map<string, InteractionPatternCandidate>,
): void {
  for (const rule of INTERACTION_PATTERN_RULES) {
    if (!rule.pattern.test(sentence)) {
      continue;
    }

    const existing = patternMap.get(rule.patternType);
    const evidence = createEvidence({
      conversationId,
      message,
      supportingText: sentence,
      extractionMethod: 'heuristic',
      assertionStatus: 'heuristically-inferred',
    });

    if (existing) {
      existing.frequency += 1;
      existing.evidence.push(evidence);
    } else {
      patternMap.set(rule.patternType, {
        id: deriveLogicalIdSync('bpat', {
          conversationId,
          patternType: rule.patternType,
        }),
        patternType: rule.patternType,
        description: rule.description,
        frequency: 1,
        assertionStatus: 'heuristically-inferred',
        evidence: [evidence],
      });
    }
  }
}

function resolvePreferenceConflicts(preferences: BehavioralPreference[]): PreferenceConflict[] {
  const byDimension = new Map<BehavioralDimension, BehavioralPreference[]>();
  for (const pref of preferences) {
    const list = byDimension.get(pref.dimension) ?? [];
    list.push(pref);
    byDimension.set(pref.dimension, list);
  }

  const conflicts: PreferenceConflict[] = [];
  for (const [dimension, prefs] of byDimension.entries()) {
    if (prefs.length < 2) {
      continue;
    }

    const latest = prefs[prefs.length - 1];
    if (!latest) {
      continue;
    }

    const hasReusableEarlier = prefs.slice(0, -1).some((p) => p.scope === 'reusable-candidate');
    const uncertain = hasReusableEarlier && latest.scope === 'conversation-specific';

    conflicts.push({
      id: deriveLogicalIdSync('bconf', {
        dimension,
        prefIds: prefs.map((p) => p.id),
      }),
      dimension,
      conflictingPreferenceIds: prefs.map((p) => p.id),
      resolvedPreferenceId: uncertain ? null : latest.id,
      resolutionReason: uncertain
        ? 'Earlier reusable preference conflicts with later one-time request.'
        : 'Most recent explicit user preference takes precedence.',
      uncertain,
      evidence: prefs.flatMap((p) => p.evidence),
    });
  }

  return conflicts;
}
