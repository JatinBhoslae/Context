import { BENCHMARK_FIXTURES } from './fixtures';
import type { FollowUpTest } from './types';

/**
 * All follow-up evaluation tests across all benchmark fixtures.
 * Kept strictly separate from rawTranscript inputs.
 */
export const ALL_FOLLOW_UP_TESTS: FollowUpTest[] = BENCHMARK_FIXTURES.flatMap(
  (fixture) => fixture.groundTruth.followUpTests,
);

export function getFollowUpTestsForFixture(fixtureId: string): FollowUpTest[] {
  return ALL_FOLLOW_UP_TESTS.filter((test) => test.fixtureId === fixtureId);
}
