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
