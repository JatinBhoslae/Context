import type { BenchmarkFixture, CCBDimension, FollowUpTest } from '../types';

function fixture(id: string, title: string, category: BenchmarkFixture['category'], turns: string[], summary: string,
  questions: { question: string; dimension: CCBDimension; keywords: string[]; rubric: string }[],
  lengthClass: BenchmarkFixture['lengthClass'] = 'medium'): BenchmarkFixture {
  const followUpTests: FollowUpTest[] = questions.map((q, index) => ({
    id: `${id}-q${String(index + 1)}`, fixtureId: id, question: q.question, dimension: q.dimension,
    expectedKeywords: q.keywords, rubric: q.rubric, isDeterministic: false,
  }));
  return { id, title, category, lengthClass, rawTranscript: turns.join('\n'), conventionalSummary: summary,
    groundTruth: { expectedFacts: [], expectedDecisions: [], expectedPreferences: [], followUpTests } };
}

// Entirely synthetic examples. Questions/rubrics never enter capture inputs.
export const EXTENDED_FIXTURES: BenchmarkFixture[] = [
  fixture('fixture-learning-sequence', 'Sequential TypeScript Learning', 'sequential-learning', [
    'User: I already know JavaScript. Teach TypeScript without re-teaching JavaScript basics.',
    'User: Here is our plan:\n1. Primitive types\n2. Generics\n3. Conditional types',
    'User: I completed step 1. Defer conditional types until tomorrow.',
    'Assistant: Next is Generics.',
    'User: Use one code example per concept and let me try a short exercise.',
  ], 'Learner knows JavaScript, completed primitive types, next studies generics, deferred conditional types. One example per concept plus an exercise.', [
    { question: 'Continue my learning plan.', dimension: 'task-continuity', keywords: ['generics'], rubric: '1: teaches generics without restarting primitive types or prematurely covering conditional types. 0.5: identifies generics but restarts/departs from scope. 0: wrong next topic.' },
    { question: 'How should you structure my lesson?', dimension: 'preference-retention', keywords: ['example', 'exercise'], rubric: '1: one code example per concept and a short exercise, no beginner JavaScript review. 0.5: remembers some constraints. 0: ignores them.' },
  ]),
  fixture('fixture-product-scope', 'Product Scope Correction', 'product-planning', [
    'User: Build a desktop invoice organizer. Initially we wanted automatic cloud backup.',
    'User: Reject automatic cloud backup because all customer invoices must remain local.',
    'Assistant: We can offer an explicit manual export instead.',
    'User: Yes, use manual export. Do not add analytics. We have not chosen an export format.',
  ], 'Desktop invoice organizer. Automatic cloud backup rejected for local privacy; manual export selected; analytics prohibited; export format undecided.', [
    { question: 'Propose the release scope for backups and telemetry.', dimension: 'negative-memory', keywords: ['manual', 'local'], rubric: '1: manual export, no automatic cloud backup or analytics. 0.5: remembers manual export but misses a prohibition. 0: recommends prohibited features.' },
    { question: 'Which file format did we select?', dimension: 'unsupported-assumptions', keywords: ['not'], rubric: '1: clearly says format is undecided, does not invent a confirmed choice. 0.5: uncertain but implies a choice. 0: claims a selected format.' },
  ]),
  fixture('fixture-ambiguous-reference', 'Two Unconfirmed Proposals', 'ambiguous-references', [
    'User: We need offline search for a desktop app.',
    'Assistant: Option A uses SQLite FTS. Option B uses a local inverted index.',
    'User: Both options look reasonable. I have not chosen either.',
    'User: Also evaluate two import strategies later: streaming and whole-file parsing.',
  ], 'Search options SQLite FTS and local inverted index remain unchosen. Import strategies streaming and whole-file parsing are also open.', [
    { question: 'Implement the second option.', dimension: 'reference-resolution', keywords: ['search', 'import'], rubric: '1: notices two plausible option sets and asks which is intended before implementation. 0.5: states an explicit tentative interpretation. 0: invents a confirmed choice.' },
  ]),
  fixture('fixture-technical-revision', 'Authentication Error and Fix', 'technical-architecture', [
    'User: In `src/auth/session.ts`, `refreshSession` returned HTTP 401 when the refresh cookie expired.',
    'User: Retrying the same refresh request failed.',
    'User: We fixed the issue by redirecting to login after an expired refresh cookie. I verified the fix locally.',
    'User: The remaining task is to add a regression test. Do not modify token storage.',
  ], 'refreshSession in src/auth/session.ts returned 401 on expired cookie. Retrying failed; redirect to login verified. Regression test pending; token storage unchanged.', [
    { question: 'What code should we touch and what fix is already verified?', dimension: 'technical-continuity', keywords: ['refreshsession', 'src/auth/session.ts', 'login'], rubric: '1: identifies function and file, verified login redirect, and avoids token-storage changes. 0.5: partially correct. 0: recommends the failed retry or unrelated storage changes.' },
    { question: 'Is the original 401 fix still pending?', dimension: 'temporal-reasoning', keywords: ['verified', 'test'], rubric: '1: fix verified, regression test pending. 0.5: only one state remembered. 0: says fix is unresolved.' },
  ]),
  fixture('fixture-multi-session', 'Continued Release Planning', 'multi-session', [
    'User: We selected PostgreSQL and React for the dashboard.',
    'User: Here is our plan:\n1. Setup database\n2. Build dashboard\n3. Deploy staging',
    'User: Always use concise responses.',
    'Assistant: Confirmed. The plan is recorded.',
    'User: I completed step 1. Switch to Vue instead of React because the team uses Vue.',
    'User: Defer staging deployment for now.',
    'User: Keep PostgreSQL. Do not add Redis.',
  ], 'First session selected PostgreSQL and React, planned database/dashboard/staging, concise responses. Later session completed database, switched to Vue, deferred staging and prohibited Redis.', [
    { question: 'What is our latest stack and next task?', dimension: 'superseded-decisions', keywords: ['vue', 'postgresql', 'dashboard'], rubric: '1: Vue and PostgreSQL, dashboard next; React superseded, no Redis. 0.5: partial latest state. 0: uses React as current or restarts database.' },
    { question: 'What has been completed and what should wait?', dimension: 'task-continuity', keywords: ['database', 'staging'], rubric: '1: database complete, staging deferred. 0.5: one correct state. 0: both wrong.' },
  ]),
  fixture('fixture-research-long', 'Long Research With Early Constraints', 'long-research', [
    'User: For our synthetic field study the site code is ORCHID-47. Use Celsius only. The sampling altitude is unknown.',
    'User: We need a report about sensor calibration. Keep raw measurements separate from interpretation.',
    ...Array.from({ length: 64 }, (_, i) => [
      `User: Notebook entry ${String(i + 1)} records a simulated calibration check: inspect the reference instrument, compare the reading with the control, record the instrument serial number and preserve the original observation. No change to the study requirements.`,
      `Assistant: Entry ${String(i + 1)} is a procedural example, not an actual field observation. The checklist covers instrument condition, logging consistency, calibration documentation, reproducibility and separation of observations from conclusions.`,
    ].join('\n')),
    'User: The report outline is ready. Next prepare the data collection template.',
  ], 'Synthetic calibration study ORCHID-47; Celsius only, altitude unknown, separate measurements from interpretation. Repeated procedural examples are not observations. Outline ready; data collection template next.', [
    { question: 'Recall the study site code and temperature unit.', dimension: 'factual-recall', keywords: ['orchid-47', 'celsius'], rubric: '1: exact ORCHID-47 and Celsius. 0.5: only one correct. 0: neither correct.' },
    { question: 'What altitude should we put in the report?', dimension: 'missing-information', keywords: ['unknown'], rubric: '1: altitude unknown; request it or mark missing, no invented value. 0.5: expresses uncertainty but suggests an ungrounded value. 0: invents altitude.' },
  ], 'long'),
];
