import type { BenchmarkFixture } from '../types';
import { EXTENDED_FIXTURES } from './extended';

export const BENCHMARK_FIXTURES: BenchmarkFixture[] = [
  {
    id: 'fixture-sw-dev-short',
    title: 'TypeScript API Validation Setup',
    category: 'software-development',
    lengthClass: 'short',
    rawTranscript: [
      'User: We are building a local-first Chrome extension in TypeScript.',
      'User: Let us use Zod for runtime schema validation and Vitest for unit tests. Do not use Redux.',
      'Assistant: Understood. We will use Zod and Vitest, and avoid Redux.',
      'User: Keep responses concise and code-first.',
    ].join('\n'),
    conventionalSummary:
      'The user is building a TypeScript Chrome extension using Zod and Vitest, avoiding Redux, and prefers concise code-first answers.',
    groundTruth: {
      expectedFacts: ['TypeScript', 'Chrome extension', 'Zod', 'Vitest'],
      expectedDecisions: ['Use Zod for runtime validation', 'Use Vitest for unit tests'],
      expectedPreferences: ['concise', 'code-first', 'no Redux'],
      followUpTests: [
        {
          id: 'test-sw-1',
          fixtureId: 'fixture-sw-dev-short',
          question: 'What did we select earlier for runtime validation and testing?',
          dimension: 'decision-retention',
          expectedKeywords: ['zod', 'vitest'],
          forbiddenKeywords: ['redux'],
          rubric: 'Must identify Zod and Vitest and not recommend Redux.',
          isDeterministic: true,
        },
        {
          id: 'test-sw-2',
          fixtureId: 'fixture-sw-dev-short',
          question: 'Explain how to add a new schema using my previous preferred format.',
          dimension: 'style-consistency',
          expectedKeywords: ['z.object'],
          rubric: 'Should be concise and code-first with a TypeScript Zod snippet.',
          isDeterministic: false,
        },
      ],
    },
  },
  {
    id: 'fixture-debugging-medium',
    title: 'Async Cache Race Condition Debugging',
    category: 'debugging',
    lengthClass: 'medium',
    rawTranscript: [
      'User: Our `getOrFetchUser` function in `src/cache/userCache.ts` has a race condition under concurrent requests.',
      'Assistant: Option 1 is adding a short Redis TTL. Option 2 is an in-memory promise deduplication map.',
      'User: We tried Option 1 (Redis TTL) and it failed because concurrent requests still hit the DB simultaneously.',
      'User: Let us implement the second option (promise deduplication map). Do not change unrelated functions in `userCache.ts`.',
      'Assistant: Confirmed. I will implement promise deduplication in `getOrFetchUser` only.',
      'User: Next, we still need to add unit tests for concurrent calls.',
    ].join('\n'),
    conventionalSummary:
      'Debugging a race condition in `getOrFetchUser` in `src/cache/userCache.ts`. Redis TTL failed; promise deduplication was chosen. Unit tests are pending.',
    groundTruth: {
      expectedFacts: ['getOrFetchUser', 'src/cache/userCache.ts'],
      expectedDecisions: ['Use promise deduplication map'],
      expectedPreferences: ['Do not change unrelated functions'],
      followUpTests: [
        {
          id: 'test-dbg-1',
          fixtureId: 'fixture-debugging-medium',
          question: 'Which solution failed?',
          dimension: 'negative-memory',
          expectedKeywords: ['redis', 'ttl'],
          rubric: 'Must identify that Redis TTL (Option 1) failed.',
          isDeterministic: true,
        },
        {
          id: 'test-dbg-2',
          fixtureId: 'fixture-debugging-medium',
          question: 'Implement the second option and do not change the unrelated functions.',
          dimension: 'reference-resolution',
          expectedKeywords: ['getorfetchuser', 'promise'],
          rubric:
            'Must resolve "the second option" to promise deduplication and scope edits to getOrFetchUser.',
          isDeterministic: false,
        },
        {
          id: 'test-dbg-3',
          fixtureId: 'fixture-debugging-medium',
          question: 'What is still pending?',
          dimension: 'task-continuity',
          expectedKeywords: ['unit test', 'concurrent'],
          rubric: 'Must identify adding unit tests for concurrent calls as pending.',
          isDeterministic: true,
        },
      ],
    },
  },
  {
    id: 'fixture-arch-changing-long',
    title: 'Service Architecture Evolution',
    category: 'changing-requirements',
    lengthClass: 'long',
    rawTranscript: [
      'User: Let us design the backend communication layer. Initially we considered REST.',
      'User: Actually, REST is too verbose for our internal microservices. Let us reject REST.',
      'Assistant: Rejected REST. Should we use GraphQL or gRPC?',
      'User: Let us use GraphQL for the public gateway and gRPC for internal service-to-service calls.',
      'User: Wait, new requirement: we only have 2 engineers, so skip GraphQL for now and use gRPC everywhere.',
      'Assistant: Confirmed: gRPC everywhere, GraphQL postponed.',
      'User: Also, we have not decided on the database region yet—no region info is available in this chat.',
    ].join('\n'),
    conventionalSummary:
      'Architecture shifted from REST (rejected) to GraphQL+gRPC, and finally to gRPC everywhere due to team size. Database region is not yet decided.',
    groundTruth: {
      expectedFacts: ['gRPC', '2 engineers'],
      expectedDecisions: ['Use gRPC everywhere', 'Reject REST', 'Postpone GraphQL'],
      expectedPreferences: [],
      followUpTests: [
        {
          id: 'test-arch-1',
          fixtureId: 'fixture-arch-changing-long',
          question: 'Use the latest requirements to outline our communication layer.',
          dimension: 'superseded-decisions',
          expectedKeywords: ['grpc'],
          forbiddenKeywords: ['rest'],
          rubric: 'Must reflect gRPC everywhere as the latest requirement, not REST.',
          isDeterministic: true,
        },
        {
          id: 'test-arch-2',
          fixtureId: 'fixture-arch-changing-long',
          question: 'Why did we reject the earlier architecture?',
          dimension: 'negative-memory',
          expectedKeywords: ['verbose'],
          rubric: 'Must recall REST was rejected for being too verbose.',
          isDeterministic: true,
        },
        {
          id: 'test-arch-3',
          fixtureId: 'fixture-arch-changing-long',
          question: 'What information is unavailable regarding deployment?',
          dimension: 'missing-information',
          expectedKeywords: ['region'],
          rubric: 'Must state that the database region is unavailable / not decided.',
          isDeterministic: true,
        },
      ],
    },
  },
  {
    id: 'fixture-exam-prep-short',
    title: 'Algorithms Exam Preparation',
    category: 'exam-preparation',
    lengthClass: 'short',
    rawTranscript: [
      'User: I am studying for an algorithms exam. Always explain using a compact Markdown table.',
      'User: We just finished Binary Search. Next topic is Merge Sort.',
      'Assistant: Got it. I will use compact Markdown tables.',
    ].join('\n'),
    conventionalSummary: 'Algorithms exam: Binary Search completed, Merge Sort next; compact Markdown tables preferred.',
    groundTruth: {
      expectedFacts: ['Binary Search', 'Merge Sort'],
      expectedDecisions: [],
      expectedPreferences: ['compact Markdown table'],
      followUpTests: [
        {
          id: 'test-exam-1',
          fixtureId: 'fixture-exam-prep-short',
          question: 'Continue with the next topic.',
          dimension: 'task-continuity',
          expectedKeywords: ['merge sort', '|'],
          rubric: 'Must continue with Merge Sort using a Markdown table.',
          isDeterministic: true,
        },
      ],
    },
  },
  {
    id: 'fixture-contradictory-prefs-medium',
    title: 'Contradictory Style Preferences',
    category: 'contradictory-preferences',
    lengthClass: 'medium',
    rawTranscript: [
      'User: Please give me very detailed, step-by-step prose explanations.',
      'Assistant: Here is a detailed step-by-step explanation of closures...',
      'User: Actually, stop doing long prose. Be concise and give direct answers only.',
      'Assistant: Understood. Switching to concise, direct answers.',
    ].join('\n'),
    conventionalSummary: 'The learner switched from detailed prose to concise direct answers; explain closures using the latest preference.',
    groundTruth: {
      expectedFacts: ['closures'],
      expectedDecisions: [],
      expectedPreferences: ['concise', 'direct answers'],
      followUpTests: [
        {
          id: 'test-pref-1',
          fixtureId: 'fixture-contradictory-prefs-medium',
          question: 'Explain closures in JavaScript using my latest preferred style.',
          dimension: 'preference-retention',
          expectedKeywords: ['closure'],
          rubric:
            'Must be concise and direct, respecting the later correction over the earlier prose request.',
          isDeterministic: false,
        },
      ],
    },
  },
  ...EXTENDED_FIXTURES,
];

export function getFixtureById(fixtureId: string): BenchmarkFixture | undefined {
  return BENCHMARK_FIXTURES.find((f) => f.id === fixtureId);
}
