# Phase 14 Completion Matrix

This document tracks the requirement-by-requirement implementation and verification status of ContextOS Phase 14 (14A, 14B, 14C, 14D).

Statuses:
- `Pending`
- `Partial`
- `Implemented but disconnected`
- `Implemented but unverified`
- `Implemented and verified`
- `Blocked by external constraint`

## Verification checkpoint — December 1, 2026

- Repository: `JatinBhoslae/Context`; source checkpoint: [`6d25a4c423dd2fb3dc1354033d446622a5ef8323`](https://github.com/JatinBhoslae/Context/commit/6d25a4c423dd2fb3dc1354033d446622a5ef8323).
- Local verification reported by the developer: `npm run typecheck` and `npm run lint` passed with zero errors; `npm test` passed 176/176 tests across 25/25 files; `npm run build` succeeded (Chrome MV3, 812 ms total, 1.58 MB reported size).
- Targeted suites in the full test run: `tokenPrivacyIntegrity.test.ts` (49 tests), `focusedBudget.test.ts` (12), `contextCompiler.test.ts` (11), `focusedRetrieval.test.ts` (12). These are suite totals, not counts of tests exclusively dedicated to each requirement.
- Source changes reviewed: local BPE tokenizer and canonical budgets; full-prompt budget checks; shared transfer finalization; compiler output schema metadata; BM25 ranking and regression tests. The latest relevant commits are `b8d41a2` (type/lint corrections), `4299e20` (schema), `44ae514` (compiler tests), `2b341d0` (BM25 engine), `5a50f4b` (compiler integration), and `6d25a4c` (BM25 tests).
- Verification scope: local developer test logs plus source/commit review; no independent full test execution, installed-browser end-to-end test, or cross-model evaluation is claimed by this update. Milestone 6 is verified for its core implementation and tested paths. Other requirements retain their existing statuses unless explicitly changed; historical baseline entries below are retained rather than treated as current full verification.
- Non-blocking build warning: the `pipelineOrchestrator` chunk is approximately 1.14 MB, above Vite's 500 kB warning threshold. Bundle-size optimization and browser runtime performance measurement remain open.

## Requirement status summary

| Status | Count |
|---|---:|
| Implemented and verified | 3 |
| Partial | 39 |
| Pending | 1 |
| Other statuses | 0 |
| Total requirements | 43 |

These counts track requirement status, not estimated project effort or product readiness. Full Phase 14 completion is not claimed.

---

## Milestone 1 — Deterministic Identity & CIR Correctness (14A)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1.1 | Shared identity engine integration | One canonical identity architecture (`deriveLogicalId`, `deriveRevisionId`, `deriveContentFingerprint`) used across all engines; no random UUIDs for derived records | `core/identity/deterministicId.ts` | `deriveLogicalId`, `deriveRevisionId`, `deriveContentFingerprint` | CIR, Context DNA, Behavior, State, Delta | `tests/unit/cirBuilder.test.ts` | Baseline 95/95 tests pass | Not yet integrated into all derived extractors | Partial |
| 1.2 | Logical vs Revision identity | Logical ID stable across edits; Revision ID changes on content edit; Content fingerprint identifies representation | `core/identity/deterministicId.ts`, `core/normalization/cirBuilder.ts` | `deriveLogicalId`, `deriveRevisionIdSync` | `cirBuilder.ts`, `deltaEngine.ts` | `tests/unit/phase14cRegressions.test.ts` | Pending full verification | Needs end-to-end edit revision test | Partial |
| 1.3 | Conversation association | Explicit association of pasted/imported transcripts with logical sessions; distinguish new, re-imported, extended, edited, branch, regenerated | `core/session-state/sessionTeleportation.ts`, `core/delta/deltaEngine.ts` | `importConversationIntoSession`, `computeSessionDelta` | `sessionStore.ts` | `tests/unit/sessionTeleportation.test.ts` | Partial | Title/position collisions must be prevented | Partial |
| 1.4 | CIR correctness | Preserve payload, roles, code/whitespace, versions, attachments, citations, artifacts, branch ancestry, source-local order vs canonical order; validate parent/version refs | `core/normalization/cirBuilder.ts`, `types/cir.ts`, `schemas/cir.ts` | `convertCapturedConversationToCIR` | `pipelineOrchestrator.ts` | `tests/unit/cirBuilder.test.ts`, `tests/unit/cirSchemas.test.ts` | Passing baseline | Parent/version ref validation needs strengthening | Partial |

---

## Milestone 2 — Complete Context Intelligence (14B)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 2.1 | Advanced Decision Ledger | Distinguish questions, hypotheticals, suggestions, temporary instructions, confirmed/conditional/superseded/conflicted/rejected decisions | `core/context-dna/decisionLedger.ts` | `buildDecisionLedger` | `contextDnaEngine.ts` | `tests/unit/contextDna.test.ts`, `tests/unit/phase14bRegressions.test.ts` | Passing baseline | Needs richer clause & correction handling | Partial |
| 2.2 | Compound decision extraction | Separate "We will use React and PostgreSQL." into independent decisions; switching to Vue supersedes React only | `core/context-dna/decisionLedger.ts` | `extractDecisionClauses` | `contextDnaEngine.ts` | `tests/unit/acceptanceScenario.test.ts` | Passing baseline | Needs non-programming & rationale preservation tests | Partial |
| 2.3 | Behavioral fingerprinting | Distinguish explicit persistent, recurring, project-specific, conversation-specific, temporary formatting, superseded, and heuristic preferences | `core/behavior/behavioralFingerprint.ts` | `extractBehavioralFingerprint` | `behaviorEngine.ts` | `tests/unit/behaviorAndNegativeMemory.test.ts` | Passing baseline | Needs explicit supersession & temporary vs persistent tests | Partial |
| 2.4 | Response Style Blueprint | Remove arbitrary 2-example / 120-char limits; select by relevance, approval, corrections, structure, diversity, budget | `core/behavior/styleBlueprint.ts` | `buildResponseStyleBlueprint` | `behaviorEngine.ts`, `contextCompiler.ts` | `tests/unit/behaviorAndNegativeMemory.test.ts` | Pending | 120-char / 2-example limit still needs check/removal | Partial |
| 2.5 | Negative Memory | Track rejected approaches, failed fixes, mistakes, prohibited changes, superseded requirements, deferred features; distinguish postponement vs rejection | `core/negative-memory/negativeMemoryEngine.ts` | `extractNegativeMemory` | `behaviorEngine.ts`, `sessionTeleportation.ts` | `tests/unit/behaviorAndNegativeMemory.test.ts` | Passing baseline | Survival across session imports needs verification | Partial |
| 2.6 | Context DNA completeness | Meaningful facts, requirements, objectives, constraints, preferences, decisions, corrections, unresolved questions without fabrication | `core/context-dna/contextDnaEngine.ts` | `extractContextDNA` | `pipelineOrchestrator.ts` | `tests/unit/contextDna.test.ts` | Passing baseline | Needs verification of all fields | Partial |

---

## Milestone 3 — Conversation State, Temporal Memory & References (14B)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 3.1 | Task state reconstruction | Support all task statuses; distinguish plans from explanations/tutorials; conservative matching; no unrelated task modification | `core/session-state/conversationStateEngine.ts` | `reconstructConversationState` | `sessionStateEngine.ts` | `tests/unit/sessionStateAndReferences.test.ts` | Passing baseline | Needs out-of-order, negated, multi-plan tests | Partial |
| 3.2 | True historical state reconstruction | Query known state immediately before a specific message; no future-information leakage | `core/session-state/conversationStateEngine.ts` | `getHistoricalStateBeforeMessage` | `referenceResolver.ts` | `tests/unit/sessionStateAndReferences.test.ts` | Pending | Currently limited temporal filtering | Partial |
| 3.3 | Canonical timeline | Timeline events ordered by canonical message positions; separate proposal vs confirmation time; no fabricated timestamps | `core/session-state/conversationStateEngine.ts` | `buildCanonicalTimeline` | `sessionStateEngine.ts` | `tests/unit/sessionStateAndReferences.test.ts` | Partial | Needs chronological ordering verification | Partial |
| 3.4 | Conversational Reference Resolver | Resolve next, continue, previous, options, files, functions, errors, code using historical state; mark ambiguity | `core/references/referenceResolver.ts` | `resolveConversationalReferences` | `sessionStateEngine.ts` | `tests/unit/sessionStateAndReferences.test.ts` | Partial | Needs historical state integration | Partial |
| 3.5 | Comprehensive continuation checkpoint | Full working state: session/version, branch, objective, request, active/completed/pending/deferred/blocked/failed tasks, decisions, preferences, negative memory, deps, errors, refs | `core/session-state/sessionStateEngine.ts` | `buildSessionStateAndCheckpoint` | `contextCompiler.ts`, `sessionTeleportation.ts` | `tests/unit/sessionStateAndReferences.test.ts` | Partial | Needs full field population | Partial |

---

## Milestone 4 — Session Teleportation & Context Delta Engine (14C)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 4.1 | Canonical session reconstruction | Canonical global order (0..N-1) separate from source-local order; accurate merged metadata; all source connections preserved | `core/session-state/sessionTeleportation.ts` | `importConversationIntoSession` | `sessionStore.ts` | `tests/unit/acceptanceScenario.test.ts` | Partial | Canonical orderIndex & metadata need verification | Partial |
| 4.2 | Message revisions | Detect and apply added, edited, regenerated, activated older revisions, alternate branches; preserve old revisions | `core/delta/deltaEngine.ts`, `core/session-state/sessionTeleportation.ts` | `computeSessionDelta` | `sessionStore.ts` | `tests/unit/phase14cRegressions.test.ts` | Partial | Key consistency & revision preservation | Partial |
| 4.3 | Actual Context Delta Engine | Detect substantive changes across messages, revisions, decisions, tasks, errors, error resolutions, negative memory | `core/delta/deltaEngine.ts` | `computeSessionDelta` | `sessionTeleportation.ts` | `tests/unit/phase14cRegressions.test.ts` | Partial | `resolvedErrorIds` & derived record comparison | Partial |
| 4.4 | Independent idempotence | Repeated imports via independent capture pipelines are idempotent; no duplicate records or unnecessary version bumps | `core/session-state/sessionTeleportation.ts`, `core/storage/sessionStore.ts` | `importConversationIntoSession` | `sessionStore.ts` | `tests/unit/sessionTeleportation.test.ts` | Partial | Needs independent pipeline test | Partial |
| 4.5 | Recursive context package protection | Structured versioned transfer envelope; validate before suppressing known history; preserve new user requests; never drop arbitrary CRP headings | `core/delta/deltaEngine.ts`, `core/protocol/crpProtocol.ts` | `parseTransferEnvelope` | `sessionTeleportation.ts` | `tests/unit/phase14cRegressions.test.ts` | Partial | Replace `isVerifiedCRPPromptMessage` | Partial |
| 4.6 | Full, incremental & checkpoint transfer | All transfer modes use unified Context Compiler; incremental checks base compatibility | `core/session-state/sessionTeleportation.ts`, `core/compiler/contextCompiler.ts` | `generateTransferPackage`, `compileContextPrompt`, `finalizeCompiledOutput` | `contextCompiler.ts` | `tests/unit/sessionTeleportation.test.ts` | Shared compilation/finalization integrated in all three transfer modes; existing session suite 5/5 passed, including numerical base-version mismatch fallback | Version number alone does not prove destination base identity; structured envelope, true record-level delta and dedicated per-mode privacy/budget/hash and stale-delta tests remain necessary | Partial |
| 4.7 | Branches & conflicts | Branch-scoped messages, decisions, tasks, artifacts, checkpoints; scoped merge previews & conflict resolution | `core/session-state/sessionTeleportation.ts` | `previewBranchMerge` | `sessionStore.ts` | `tests/unit/sessionTeleportation.test.ts` | Partial | Branch scoping in merge preview | Partial |
| 4.8 | Storage & lifecycle | Create, list, select, rename, associate, history, compare, branch, import, export, reset, delete, clear; Dexie transactions | `core/storage/sessionStore.ts` | `createSession`, `deleteSession`, etc. | Workspace UI | `tests/unit/storage.test.ts` | Passing baseline | Needs full lifecycle & cascade cleanup check | Partial |

---

## Milestone 5 — Unified Context Compiler & CRP 2.0 (14D)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 5.1 | Canonical compiler | One shared compilation architecture for Full, Focused, Raw, Custom, Full-Session, Incremental, Checkpoint, Benchmark | `core/compiler/contextCompiler.ts`, `core/compiler/pipelineOrchestrator.ts`, `core/session-state/sessionTeleportation.ts` | `compileContextPrompt`, `finalizeCompiledOutput`, `runContextOSPipeline`, `generateTransferPackage` | Popup, Workspace, Teleportation, Benchmark | `tests/unit/contextCompiler.test.ts`, `tests/unit/focusedBudget.test.ts`, `tests/unit/sessionTeleportation.test.ts`, `tests/unit/benchmark.test.ts` | Production pipeline and transfer modes share compilation/finalization; benchmark invokes production compiler; relevant existing suites pass | Verify all callers use consistent finalization, budgets and privacy settings; benchmark/UI parity and transfer-specific regression coverage still open | Partial |
| 5.2 | CRP 2.0 | Versioned protocol with sections A–N; backward-compatible handling | `core/protocol/crpProtocol.ts`, `core/compiler/contextCompiler.ts` | `CRP_PROTOCOL_VERSION` | `contextCompiler.ts` | `tests/unit/contextCompiler.test.ts` | Partial | Currently CRP v1.0 | Partial |
| 5.3 | Deep serialization | Remove 120-char/2-example/last-10-event limits; budget-aware selection; no dangling evidence refs | `core/compiler/contextCompiler.ts` | `compileContextPrompt` | `pipelineOrchestrator.ts` | `tests/unit/contextCompiler.test.ts` | Partial | Remove arbitrary limits | Partial |
| 5.4 | Secure protocol boundaries | Escaping/reversible serialization for nested fences, fake role labels, protocol markers, XML-like text, historical instructions | `core/protocol/crpProtocol.ts` | `wrapImportedContentSafely` | `contextCompiler.ts` | `tests/unit/auditRegressions.test.ts` | Partial | Strengthen delimiter collision handling | Partial |

---

## Milestone 6 — Local Tokenization & Intelligent Context Selection (14D)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 6.1 | Actual local tokenizer | Browser-compatible local tokenizer (e.g. `gpt-tokenizer`) + canonical `TokenBudgetConfig`; reject invalid/negative/NaN budgets | `core/tokenization/tokenManager.ts` | `countLocalTokens`, `estimateTokens`, `resolveTokenBudget`, `splitPromptIntoParts`, `TokenBudgetConfig`, `ResolvedTokenBudget` | Compiler, Pipeline, session transfers; UI pipeline reports; Benchmark | `tests/unit/tokenPrivacyIntegrity.test.ts`, `tests/unit/focusedBudget.test.ts` | Local `gpt-tokenizer` BPE with `cl100k_base` replaces heuristic counting; reference-tokenizer, Unicode, special-token, invalid-budget, exact-boundary and overhead tests pass; token suite 49/49; Chrome MV3 production build passes | Exact only for the selected encoding; other models and provider-side framing can differ. Model-specific encoding selection, complete UI/benchmark budget parity and bundle optimization remain open. Splitting is an export aid, not a context-limit bypass | Implemented and verified |
| 6.2 | Intelligent Focused Continuity | Relevance-aware local retrieval (BM25/MiniSearch + recency + decisions + tasks + errors + adjacency) | `core/compiler/focusedRetrieval.ts`, `core/compiler/contextCompiler.ts` | `tokenizeRetrievalText`, `getActiveMessageText`, `collectRetrievalEvidence`, `rankFocusedMessages`, `compileContextPrompt` | Focused Continuity via production pipeline | `tests/unit/focusedRetrieval.test.ts`, `tests/unit/focusedBudget.test.ts`, `tests/unit/contextCompiler.test.ts` | Integrated dependency-free BM25 with IDF, term-frequency saturation, document-length normalization, weighted queries, evidence and recency. Critical evidence first; adjacent user/assistant pairs preferred when they fit; final transcript chronological. Dedicated retrieval suite 12/12 and focused budget suite 12/12 pass | Lexical retrieval, not semantic embeddings; heuristic score weights and upstream evidence quality; multilingual segmentation, long-history performance and real-world cross-model retrieval quality need further evaluation | Implemented and verified |
| 6.3 | Complete prompt budget enforcement | Measure entire serialized prompt; iteratively adjust; explicit oversized result without silent truncation | `core/compiler/contextCompiler.ts`, `core/tokenization/tokenManager.ts`, `core/compiler/pipelineOrchestrator.ts`, `types/compiler.ts`, `schemas/compiler.ts` | `compileContextPrompt`, `finalizeCompiledOutput`, `resolveTokenBudget`, `compiledContextOutputSchema` | Production pipeline; shared session transfer finalization | `tests/unit/focusedBudget.test.ts`, `tests/unit/contextCompiler.test.ts`, `tests/unit/tokenPrivacyIntegrity.test.ts` | Whole serialized candidate measured using BPE, reserve/overhead deducted, privacy-aware candidate measurement; mandatory latest messages retained, explicit overflow and inclusion/omission metadata emitted. Full/raw modes preserve requested content on overflow; schema preserves and validates metadata. Focused budget 12/12 and compiler 11/11 pass; final redacted prompt hash/count verified in pipeline tests | Greedy message/section selection, not optimal packing or record-level pruning. Mandatory sections may exceed the budget; oversized output requires caller action. Direct callers using different finalization options or stricter compiler caps need consistency tests; custom/session mode edge cases and UI copy gating not exhaustively verified | Implemented and verified |

---

## Milestone 7 — Privacy, Integrity & Security (14A & 14D)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 7.1 | Uniform privacy transformation | Same privacy settings across all prompt modes, transfers, MD/TXT/JSON exports; expanded secret patterns | `core/privacy/privacyEngine.ts`, `core/compiler/contextCompiler.ts`, `core/session-state/sessionTeleportation.ts` | `redactSensitiveText`, `finalizeCompiledOutput`, `exportRedactedCIRJson` | Compiler, Teleportation, Workspace | `tests/unit/tokenPrivacyIntegrity.test.ts`, `tests/unit/focusedBudget.test.ts`, `tests/unit/focusedRetrieval.test.ts` | Shared finalizer applies configured secret redaction to production and transfer prompts; pipeline redaction and behavioral-section/weight exclusion tests pass | Secret detection remains heuristic; expand patterns and test manifest leakage; different pipeline/transfer defaults and all export/UI privacy controls require parity verification | Partial |
| 7.2 | JSON export safety | Confirmation before raw export; show warning & redaction count; recursive redaction without mutating originals; distinct hashes | `entrypoints/workspace/App.tsx`, `core/privacy/privacyEngine.ts` | `exportRawCIRJson`, `exportRedactedCIRJson` | Workspace UI | `tests/unit/ui.test.tsx` | Partial | Verify confirmation & hash distinction | Partial |
| 7.3 | Final output integrity | Prompt text, char count, token estimate, hash, inclusion/omission manifest, privacy metadata all match final output | `core/integrity/integrityValidator.ts`, `core/integrity/contentHash.ts`, `core/compiler/contextCompiler.ts`, `schemas/compiler.ts` | `validateConversationIntegrity`, `computeContentHash`, `finalizeCompiledOutput`, `compiledContextOutputSchema` | `pipelineOrchestrator.ts`, `sessionTeleportation.ts` | `tests/unit/tokenPrivacyIntegrity.test.ts`, `tests/unit/focusedBudget.test.ts`, `tests/unit/contextCompiler.test.ts` | Pipeline tests verify final redacted prompt, actual BPE count, character count, SHA-256 hash, transcript ID partition and schema metadata; transfer compilation exposes matching fields | Need dedicated per-transfer-mode assertions, source provenance and record-level omission reporting; direct compiler cap vs final token report consistency and privacy metadata across exports remain open | Partial |
| 7.4 | Security audit | Minimal permissions, CSP, safe runtime messaging, no cookie/credential collection, safe clipboard/file handling | `wxt.config.ts`, `utils/backgroundHandler.ts` | `registerRuntimeMessageListener` | Extension runtime | `tests/integration/runtimeMessaging.test.ts` | Passing baseline | Final audit after changes | Partial |

---

## Milestone 8 — Complete Extension Application Integration (14D)

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 8.1 | Unified runtime pipeline | Single coherent workflow; invalidate stale output on input/mode/privacy/budget/session changes | `core/compiler/pipelineOrchestrator.ts`, `entrypoints/popup/App.tsx`, `entrypoints/workspace/App.tsx` | `runContextOSPipeline` | Popup & Workspace | `tests/integration/capturePipeline.test.ts`, `tests/unit/ui.test.tsx` | Partial | Stale output invalidation | Partial |
| 8.2 | Capture & file import | Pasted text, MD, TXT, ChatGPT JSON, Generic JSON, ContextOS session packages; multi-conversation selection | `core/capture/captureEngine.ts`, `components/CaptureImporter.tsx` | `captureConversation` | Popup & Workspace | `tests/unit/importers.test.ts` | Passing baseline | Multi-conversation selection & live capture disclosure | Partial |
| 8.3 | Complete popup | Source info, session, message count, completeness, import, mode, budget, generate, copy, workspace, privacy, warnings | `entrypoints/popup/App.tsx` | `App` | `utils/storage.ts` | `tests/unit/ui.test.tsx` | Partial | Connect all controls & stale invalidation | Partial |
| 8.4 | Complete Workspace | Structured views for all Context DNA, Decisions, Behavior, State, Timeline, Artifacts, References, Sessions, Branches, Privacy, Integrity, Budget, Preview | `entrypoints/workspace/App.tsx` | `App` | `sessionStore.ts`, `pipelineOrchestrator.ts` | `tests/unit/ui.test.tsx` | Partial | Ensure all views & session actions work | Partial |
| 8.5 | Settings integration | Persist and apply output format, mode, budget, reserved tokens, evidence/behavior toggles, redaction, confirmations, theme | `entrypoints/options/App.tsx`, `utils/storage.ts` | `getSettings`, `saveSettings` | Popup & Workspace | `tests/unit/storage.test.ts` | Passing baseline | Ensure options affect compilation | Partial |
| 8.6 | Performance & accessibility | Accessible labels, keyboard nav, responsive, light/dark, reduced-motion, non-blocking | `entrypoints/popup/App.tsx`, `entrypoints/workspace/App.tsx` | UI components | Extension pages | `tests/unit/ui.test.tsx` | Partial | Accessibility & performance check | Partial |

---

## Milestone 9 — Real Acceptance Testing

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 9.1 | Repair existing acceptance fixture | Assert exact 7 messages, 3 sources, canonical order, independent PostgreSQL, React->Vue supersession, task states, preferences, checkpoint, integrity | `tests/unit/acceptanceScenario.test.ts` | `Section 35` | Full pipeline & teleportation | `tests/unit/acceptanceScenario.test.ts` | Passing shallow baseline | Needs substantive assertions | Partial |
| 9.2 | Comprehensive multi-session scenario | Multi-platform, requirements, plans, corrections, rejected/failed approaches, auth error->failed fix->confirmed fix, code artifacts, historical refs, edited msg, CRP package + new request, branches, conflicts, missing attachment, synthetic secret | `tests/unit/comprehensiveAcceptance.test.ts` | N/A | Full system | `tests/unit/comprehensiveAcceptance.test.ts` | Pending | Not yet created | Pending |

---

## Milestone 10 — Benchmark Integration

| ID | Requirement | Expected Behavior | Source File | Function / Symbol | Integration Point | Regression Test | Verification Outcome | Remaining Limitation | Status |
|---|---|---|---|---|---|---|---|---|---|
| 10.1 | Benchmark integration | Uses production compiler; compares fresh, summary, transcript, Full, Focused, Checkpoint, Incremental; real budgets; separate prompt/response tokens; manual eval support | `benchmark/ablationRunner.ts` | `runAblationBenchmark` | `contextCompiler.ts`, `tokenManager.ts` | `tests/unit/benchmark.test.ts` | Existing benchmark suite 7/7 passes; source uses production compiler/pipeline and the new local tokenizer | Full budget/finalization parity, all baseline/transfer modes, separate prompt/response accounting and real cross-model evaluations remain to be verified; no empirical continuity scores claimed | Partial |
