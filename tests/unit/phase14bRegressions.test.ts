import { describe, expect, it } from 'vitest';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { deriveLogicalIdSync } from '../../core/identity/deterministicId';

describe('Phase 14B — Deep Context Intelligence Regression Tests', () => {
  it('does not classify questions as confirmed decisions', async () => {
    const result = await runContextOSPipeline({
      rawContent: 'User: Should we use React?\nAssistant: React is one option.',
    });
    const confirmed = result.dna.decisionLedger.filter((d) => d.status === 'confirmed');
    expect(confirmed).toHaveLength(0);
  });

  it('recognizes React -> Vue switch as superseding frontend-framework decision', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'User: We will use React.',
        'Assistant: Using React.',
        'User: Actually, we switched to Vue.',
      ].join('\n'),
    });
    const reactEntry = result.dna.decisionLedger.find((d) =>
      d.proposedOption.toLowerCase().includes('react'),
    );
    const vueEntry = result.dna.decisionLedger.find((d) =>
      d.proposedOption.toLowerCase().includes('vue'),
    );
    expect(reactEntry?.status).toBe('superseded');
    expect(vueEntry?.status).toBe('confirmed');
    expect(vueEntry?.subject).toBe('frontend-framework');
  });

  it('handles negated completion statements and out-of-order task completion', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'User: Here is our implementation plan:\n1. Setup database\n2. Build authentication\n3. Add tests',
        'User: I have not completed authentication.',
        'User: I completed the tests task.',
      ].join('\n'),
    });

    const authTask = result.sessionState.state.pendingTasks.find((t) =>
      t.title.toLowerCase().includes('authentication'),
    );
    const testTask = result.sessionState.state.completedTasks.find((t) =>
      t.title.toLowerCase().includes('tests'),
    );
    expect(authTask).toBeDefined();
    expect(testTask).toBeDefined();
  });

  it('ignores ordinary numbered explanation lists that are not task plans', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'Assistant: There are two reasons why caching helps:\n1. Lower latency\n2. Reduced database load',
      ].join('\n'),
    });
    expect(result.sessionState.state.pendingTasks).toHaveLength(0);
  });

  it('resolves "the second option" to the actual second numbered option', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'Assistant: Here are two options:\n1. Redis TTL\n2. Promise deduplication',
        'User: Let us implement the second option.',
      ].join('\n'),
    });
    const entry = result.sessionState.referenceIndex.entries.find(
      (e) => e.phrase.toLowerCase() === 'the second option',
    );
    expect(entry).toBeDefined();
    expect(entry?.candidates[0]?.label).toContain('Promise deduplication');
  });

  it('never resolves an earlier "next" reference using tasks introduced later', async () => {
    const result = await runContextOSPipeline({
      rawContent: ['User: What is next?', 'User: Here is our plan:\n1. Future task'].join('\n'),
    });
    const entry = result.sessionState.referenceIndex.entries.find(
      (e) => e.phrase.toLowerCase() === 'next',
    );
    expect(entry).toBeDefined();
    expect(entry?.candidates).toHaveLength(0);
  });

  it('keeps hypothetical statements uncertain and negative constraints non-confirmed', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'User: We might use React.',
        'User: We should not use MongoDB.',
      ].join('\n'),
    });
    const confirmed = result.dna.decisionLedger.filter((d) => d.status === 'confirmed');
    expect(confirmed).toHaveLength(0);
    const mongoConfirmed = result.dna.decisionLedger.find(
      (d) =>
        d.status === 'confirmed' &&
        (d.selectedOption ?? d.proposedOption).toLowerCase().includes('mongodb'),
    );
    expect(mongoConfirmed).toBeUndefined();
  });

  it('keeps compound decisions independent when switching frontend framework', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'User: We will use React and PostgreSQL.',
        'User: Actually, switch to Vue.',
      ].join('\n'),
    });
    const pg = result.dna.decisionLedger.find(
      (d) =>
        d.status === 'confirmed' &&
        (d.selectedOption ?? d.proposedOption).toLowerCase().includes('postgresql'),
    );
    const react = result.dna.decisionLedger.find((d) =>
      (d.selectedOption ?? d.proposedOption).toLowerCase().includes('react'),
    );
    const vue = result.dna.decisionLedger.find(
      (d) =>
        d.status === 'confirmed' &&
        (d.selectedOption ?? d.proposedOption).toLowerCase().includes('vue'),
    );
    expect(pg).toBeDefined();
    expect(react?.status).toBe('superseded');
    expect(vue).toBeDefined();
  });

  it('handles deferred and blocked tasks without modifying unrelated tasks', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'User: Here is our plan:\n1. Setup database\n2. Build authentication\n3. Deploy to production',
        'User: Authentication is blocked.',
        'User: Skip deployment for now.',
      ].join('\n'),
    });
    const auth = result.sessionState.state.blockedTasks.find((t) =>
      t.title.toLowerCase().includes('authentication'),
    );
    const deploy = result.sessionState.state.deferredTasks.find((t) =>
      t.title.toLowerCase().includes('deploy'),
    );
    const db = result.sessionState.state.pendingTasks.find((t) =>
      t.title.toLowerCase().includes('database'),
    );
    expect(auth).toBeDefined();
    expect(deploy).toBeDefined();
    expect(db).toBeDefined();
  });

  it('prevents delimiter collisions in deterministic ID derivation', () => {
    const id1 = deriveLogicalIdSync('test', ['a|b', 'c']);
    const id2 = deriveLogicalIdSync('test', ['a', 'b|c']);
    expect(id1).not.toBe(id2);

    const id3 = deriveLogicalIdSync('test', { a: '1&b=2' });
    const id4 = deriveLogicalIdSync('test', { a: '1', b: '2' });
    expect(id3).not.toBe(id4);
  });

  it('preserves confirmed React decision when user says "We might use Vue."', async () => {
    const result = await runContextOSPipeline({
      rawContent: ['User: We will use React.', 'User: We might use Vue.'].join('\n'),
    });
    const react = result.dna.decisionLedger.find(
      (d) =>
        d.status === 'confirmed' &&
        (d.selectedOption ?? d.proposedOption).toLowerCase().includes('react'),
    );
    const vue = result.dna.decisionLedger.find((d) =>
      (d.selectedOption ?? d.proposedOption).toLowerCase().includes('vue'),
    );
    expect(react).toBeDefined();
    expect(vue?.status).toBe('proposed');
  });

  it('does not defer or block unrelated tasks when target does not match', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'User: Here is our plan:\n1. Setup database\n2. Build authentication',
        'User: Skip analytics for now.',
        'User: Billing is blocked.',
      ].join('\n'),
    });
    expect(result.sessionState.state.deferredTasks).toHaveLength(0);
    expect(result.sessionState.state.blockedTasks).toHaveLength(0);
    expect(result.sessionState.state.pendingTasks).toHaveLength(2);
  });
});
