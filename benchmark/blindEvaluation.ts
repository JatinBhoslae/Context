import type { BlindEvaluationItem, PromptPackage } from './types';

export const BLIND_ASSESSMENT_QUESTIONS: readonly string[] = [
  '1. Feels like a continuation (1-5)',
  '2. Understands the previous working state (1-5)',
  '3. Respects earlier corrections (1-5)',
  '4. Requires unnecessary re-explanation (1-5, reverse-scored or noted)',
  '5. Uses the established communication style (1-5)',
];

/**
 * Deterministic seeded PRNG (Mulberry32) for reproducible presentation order.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Randomizes presentation order of prompt packages and hides the transfer method.
 */
export function createBlindEvaluationSet(
  packages: PromptPackage[],
  seed = 42,
): BlindEvaluationItem[] {
  const rng = createSeededRandom(seed);
  const indexed = packages.map((pkg, idx) => ({ pkg, sortKey: rng(), idx }));
  indexed.sort((a, b) => a.sortKey - b.sortKey || a.idx - b.idx);

  return indexed.map((entry, order) => ({
    blindId: `blind-${String(order + 1).padStart(2, '0')}`,
    fixtureId: entry.pkg.fixtureId,
    actualMethod: entry.pkg.method,
    promptText: entry.pkg.promptText,
    estimatedTokens: entry.pkg.estimatedTokens,
    presentationOrder: order + 1,
  }));
}

/**
 * Formats a blind evaluation sheet without revealing transfer methods.
 */
export function formatBlindEvaluationSheet(items: BlindEvaluationItem[]): string {
  const lines: string[] = [
    '# ContextOS CCB Blind Evaluation Sheet',
    '',
    '## Assessment Questions',
    ...BLIND_ASSESSMENT_QUESTIONS,
    '',
    '## Blinded Context Packages',
  ];

  for (const item of items) {
    lines.push(
      `### ${item.blindId} (Order #${String(item.presentationOrder)}, ${String(item.estimatedTokens)} est. tokens)`,
    );
    lines.push('````text');
    lines.push(item.promptText || '(Empty — No Context)');
    lines.push('````', '');
  }

  return lines.join('\n');
}
