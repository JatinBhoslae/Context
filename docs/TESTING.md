# Testing Strategy & Verification

## Test Layers

| Layer               | Runner                               | Location             | Scope                                                                                                                                                                     |
| ------------------- | ------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit Tests          | Vitest (`happy-dom`)                 | `tests/unit/`        | Zod schemas, local storage, Turndown HTML-to-Markdown normalization, all 4 importers & edge-case fixtures, React popup/capture/options UI                                 |
| Integration Tests   | Vitest (`WxtVitest` + `fakeBrowser`) | `tests/integration/` | Typed runtime messaging (`sendRuntimeMessage` → `registerRuntimeMessageListener` → `handleRuntimeMessage`) and Capture Engine schema/registry pipeline                    |
| E2E Extension Tests | Playwright (`chromium`)              | `tests/e2e/`         | Loads production MV3 build from `.output/chrome-mv3`, resolves service worker & extension ID, verifies `popup.html`, interactive capture, `options.html`, and persistence |

## Running Tests Locally

```bash
npm test          # Run all Vitest unit + integration tests
npm run test:e2e  # Run Playwright E2E extension tests (requires prior `npm run build`)
npm run typecheck # Run TypeScript strict type checking
npm run lint      # Run ESLint strictTypeChecked checks
```

## Playwright Notes

- Playwright tests load the built unpacked extension at `.output/chrome-mv3` using `chromium.launchPersistentContext` with `--disable-extensions-except` and `--load-extension`.
- Always run `npm run build` before `npm run test:e2e`.
- Install Playwright's Chromium binary once per machine if missing: `npx playwright install chromium`.


## Milestone 8B–8G verification

Run `npm run typecheck && npm run lint && npm test && npm run build`, then `npm run test:e2e`. New suites: `tests/unit/fileImport.test.ts`, `tests/unit/sessionLifecycle.test.ts`, `tests/unit/optionsSettings.test.tsx`, and `tests/integration/applicationFlow.test.tsx`. Existing UI tests now wait for validated settings loading and preserve privacy/concurrency assertions. The Chrome E2E case additionally exercises persisted output format, multi-conversation file selection and session creation/import/transfer.

Manually verify keyboard navigation, light/dark/system across all three pages, bad budget drafts, stale output on changes, handoff cancel/consume/expiry, backup replacement cancellation, corrupted backup rejection, and raw/redacted export warnings. Capture actual build size and representative compile latencies. The source-batch environment could not install npm dependencies (registry DNS failure); no new test or production build is reported as passing.

## Core correctness regression checkpoint

`npx vitest run tests/unit/coreCorrectness.test.ts tests/unit/sessionTeleportation.test.ts tests/unit/phase14bRegressions.test.ts tests/unit/phase14cRegressions.test.ts tests/unit/sessionStateAndReferences.test.ts tests/unit/focusedBudget.test.ts tests/unit/contextCompiler.test.ts`

The 16 new regression cases cover source identity and revision reactivation, canonical update IDs, collision avoidance, exact-known prompt handling, versioned evidence, integrity reference validation, task delta changes, earlier-state references, artifact attribution, explicit decisions and supersession timing, false completion, metadata compilation, scoped branch preview and checkpoint state. Full-suite expected count is 399 in 33 files (prior verified 383 + 16 new). Run full typecheck, lint, tests, build and E2E before committing. Limited core smoke checks passed, but npm dependencies were not available in the preparation environment; do not substitute those checks for the actual Vitest/Playwright results.


## Batch 3 verification

`npx vitest run tests/unit/selectionCapture.test.ts tests/unit/importers.test.ts tests/integration/runtimeMessaging.test.ts`

Ten new selected-text/privacy/storage cases and four new runtime handoff tests bring the expected suite to 413 tests in 34 files, based on the verified 399/33 baseline. The full Chrome test additionally checks declared permissions, absence of host/content-script permissions, and actual Popup-to-Workspace single-use handoff through the background worker. Playwright does not verify the native browser context-menu UI: reload the extension, use a local/owned or otherwise permitted HTTP(S) test page, highlight non-editable main-frame text, choose **Send selected text to ContextOS**, confirm review text and incomplete-capture warning, compile, and reload the Workspace to verify no source is restored. Verify editable fields, incognito and invalid input fail safely. Do not test against a service in a manner its terms disallow.

Run the entire `npm run typecheck && npm run lint && npm test && npm run build` and `npm run test:e2e`. The preparation environment could not install dependencies; these commands have not been reported as passing for this batch.

## Batch 4 release acceptance

Run `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e` from the project root. Expected: 422 Vitest cases in 35 files and 2 Playwright tests, subject to local execution. `tests/unit/comprehensiveAcceptance.test.ts` covers production pipeline/session boundaries and negative cases. The second Chrome test exercises actual download bytes, persisted sessions, restore cancellation/replacement and stale delta fallback. It does not click Chrome's native context menu, assess screen-reader behavior, or evaluate a destination AI.

After the production build, run `python3 scripts/check_release.py`. This static inspection fails on unexpected permissions, provider injection configuration, CSP mismatch or missing entrypoints. Large chunks are reported, not silently suppressed. Record the actual size and fingerprint in the release verification record. Do not claim browser performance from build time or artifact size.

## Batch 5 study verification

`tests/unit/studyBenchmark.test.ts` adds eight tests for dataset coverage, configuration, missing review accounting, zero scores/token separation, budget exclusions, invalid responses, production prompt generation/hash verification, and base-aware incremental transfer. Normal `npm test` does not execute experiment generation. Opt-in `npm run benchmark:prepare` and `npm run benchmark:report` use separate Vitest configuration; selection by test name intentionally excludes the other experiment task. Expected baseline after local verification: 430/430 tests in 36 files; two Chrome E2E tests unchanged. See `docs/BENCHMARK_STUDY.md`. No destination model performance is measured by unit tests.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

## Real-world continuity correction

Run `npx vitest run tests/unit/realWorldContinuity.test.ts` followed by the complete project checks. Fourteen new cases cover explicit copied labels, manual range validation and preservation, unknown-speaker extraction, academic error false positives, historical question status, the 7,040-token focused regression, full preservation, oversized assistant/user distinction, Unicode/privacy segmentation, and evidence-line deduplication. Baseline 441 + 14 = expected 455 tests across 38 files (not a reported pass until executed). The real academic transcript is not committed as a fixture. Repeat the actual ChatGPT selection/Workspace test separately, inspect unknown count, excerpt count, and exact final token report before sending to a fresh AI conversation.

## Product validation regressions

`finalProductValidation.test.ts`, `structuredPaste.test.tsx` and new Workspace copy tests target supplied markup, unsafe/ambiguous fragments, local HTML import, synthetic repeated migrations, successive CRP2 deltas, stage measurements and clipboard safety. Expected 466 tests / 40 files, pending full execution. `npm run benchmark:profile:v2` adds a separate 35-sample staged profile. Manual external testing and scoring instructions: `PRODUCT_VALIDATION.md`.

### Context intelligence correction regression gate

Run `npx vitest run tests/unit/contextIntelligenceCorrection.test.ts` (15 cases), then the entire suite and browser build/E2E sequence. The test uses synthetic fixture turns and an actual local saved-session merge; no external AI calls. See `CONTEXT_INTELLIGENCE_CORRECTION.md` for manual prompt checks and the limits of the preparation-environment smoke tests.

### Production preparation

Run `python3 -m unittest discover -s tests/release -p 'test_*.py' -v` (ten independent Python release-tool tests) in addition to full Vitest (expected 483/42 files), Chrome E2E and release inspection. The two new CaptureImporter tests cover title filtering/selection and confirmation-gated clearing. See `RELEASE_PREPARATION.md`.
