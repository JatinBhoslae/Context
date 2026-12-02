# Development Status

**Current Phase**: Phase 14D — Core Engine Reconstruction, UI Integration & Verification  
**Status**: Complete (`core/identity/deterministicId.ts`, Workspace raw/redacted JSON exports, Section 35 multi-session acceptance test, `README.md`, and full verification passing; CCB benchmark remains implemented and unevaluated)

## Implemented in Phase 1

- WXT (`0.21.5`) + React `19.3.x` + strict TypeScript (`5.9.x`) + Tailwind CSS v4 + ESLint (`strictTypeChecked`) + Prettier + Vitest + Playwright setup.
- Minimal MV3 manifest (`["storage"]` permission only, explicit CSP).
- Functional popup, options page, typed runtime messaging (`utils/messaging.ts`), background router (`utils/backgroundHandler.ts`), and local settings persistence (`utils/storage.ts`).

## Implemented in Phase 2

- **Capture Types & Runtime Schemas**:
  - `types/capture.ts`, `schemas/capture.ts` — Full contracts for `CapturedConversation`, `CapturedMessage`, `CompletenessReport`, `AttachmentReference`, `ArtifactRecord`, `CitationRecord`, `BranchSummary`, `CaptureWarning`, and `PlatformCapabilities`.
  - Explicit distinction between `contentAvailability: 'available' | 'empty' | 'unavailable'`.
- **HTML-to-Markdown Lossless Normalization (`core/normalization/`)**:
  - `core/normalization/markdownUtils.ts` — Line ending normalization and fence-aware code block extraction (`extractCodeBlocksFromMarkdown`, `computeSafeFence`).
  - `core/normalization/htmlToMarkdown.ts` — `TurndownService` + `turndown-plugin-gfm` (`gfm`) with custom rules preserving code indentation, programming language labels, nested backtick fences, inline code, TeX/KaTeX/MathML math notation, tables, Unicode, and raw HTML retention (`rawHtml`) + `lossyRiskReasons`.
- **Platform Adapter Architecture (`adapters/`)**:
  - `adapters/base.ts` — `PlatformAdapter` interface.
  - `adapters/importerAdapters.ts` — Capability-annotated adapters for ChatGPT export, Generic JSON, Markdown transcript, and Pasted Text.
  - `adapters/platformDescriptors.ts` — Prepared adapter interfaces/descriptors for `Claude`, `Gemini`, `Perplexity`, and `DeepSeek` (honestly reporting `supportsImport: false`, `supportsLiveDomExtraction: false`, `authorizedDomOnly: true`).
  - `adapters/registry.ts` — `AdapterRegistry` and `defaultAdapterRegistry` for compatibility detection and capability reporting.
- **Initial Importers (`importers/`)**:
  - `importers/chatgptExportImporter.ts` — Official ChatGPT `conversations.json` mapping tree parser (branches, edited/regenerated flags, timestamps, citations, attachment metadata & `asset_pointer` references, hidden system node filtering).
  - `importers/genericJsonImporter.ts` — Generic structured JSON envelope/array importer (including HTML message normalization via Turndown).
  - `importers/markdownImporter.ts` — Fence-safe Markdown transcript importer with frontmatter & role header parsing.
  - `importers/pastedTextImporter.ts` — Pasted transcript importer with speaker prefix detection and verbatim unattributed fallback.
- **Capture Engine & Popup Import UI**:
  - `core/capture/captureHelpers.ts` & `core/capture/captureEngine.ts` — Unified capture orchestrator with malformed JSON rejection, duplicate record reporting, unavailable attachment reporting, and completeness verification.
  - `components/CaptureImporter.tsx` wired into `entrypoints/popup/App.tsx` for offline paste/file import and completeness inspection.

## Implemented in Phase 3

- **CIR Types & Zod Runtime Schemas (`types/cir.ts`, `schemas/cir.ts`)**:
  - Full TypeScript interfaces and Zod v4 schemas for all 22 CIR data models (`Conversation`, `Message`, `MessageVersion`, `ConversationBranch`, `ContentBlock`, `Attachment`, `Citation`, `SourceReference`, `CaptureMetadata`, `CaptureWarning`, `ContextEvidence`, `UserPreference`, `ContextFact`, `ContextDecision`, `ContextCorrection`, `RejectedApproach`, `TaskState`, `SessionCheckpoint`, `ReferenceMapping`, `ContextDNA`, `ContextDelta`, `IntegrityReport`).
  - Discriminated union for 10 typed `ContentBlock` variants (`plain-text`, `markdown`, `code`, `table`, `math`, `image-ref`, `doc-ref`, `hyperlink`, `artifact`, `unknown`).
  - Evidence & provenance model with `AssertionStatus` (`explicitly-stated`, `suggested-by-assistant`, `confirmed-by-user`, `heuristically-inferred`, `superseded`, `rejected`, `unknown`) and `ConflictStatus`.
- **Deterministic Content Hashing (`core/integrity/contentHash.ts`)**:
  - `canonicalStringify`, `computeContentHash`, and `computeCanonicalHash` using Web Crypto SHA-256.
- **CIR Builder, Migration & Serialization (`core/normalization/`)**:
  - `core/normalization/cirBuilder.ts` — `convertCapturedConversationToCIR` converting Phase 2 `CapturedConversation` into versioned CIR without auto-merging identical messages.
  - `core/normalization/cirMigration.ts` — `CIRMigrationRegistry` and `migrateCIRToLatest` for schema versioning (`CIR_SCHEMA_VERSION = 1`).
  - `core/normalization/cirSerializer.ts` — `serializeCIR`, `deserializeCIR`, and `validateCIRRoundTrip` preserving Unicode, multiline content, and code with structured validation errors.

## Implemented in Phase 4

- **Context DNA Extraction Types & Schemas (`types/contextDna.ts`, `schemas/contextDna.ts`)**:
  - `ContextDNAExtractionResult`, `DecisionLedgerEntry`, `ConflictRecord`, `TechnicalArtifactIndex`, `ChronologicalEvent`, `UnresolvedQuestion`, `ContextCandidate`.
- **Local Text Analysis & Evidence (`core/context-dna/textAnalysis.ts`)**:
  - Fence-aware sentence segmentation (`segmentSentences`), tokenization, Jaccard token similarity, explicit confirmation/rejection patterns, and `createEvidence`.
- **Technical Context & Decision Ledger (`core/context-dna/technicalExtractor.ts`, `core/context-dna/decisionLedger.ts`)**:
  - Indexes languages, frameworks, libraries, file paths, function names, API endpoints, CLI commands, code blocks, error messages, and troubleshooting attempts.
  - Tracks proposed vs confirmed vs superseded vs conflicted decisions; prevents unapproved assistant suggestions from overwriting user-confirmed decisions.
- **Modular Dimension Extractors & Engine (`core/context-dna/dimensionExtractors.ts`, `core/context-dna/contextDnaEngine.ts`)**:
  - `extractContextDNA` orchestrates all extractors locally without external AI models.

## Implemented in Phase 5

- **Behavioral & Negative Memory Types & Schemas (`types/behavior.ts`, `schemas/behavior.ts`)**:
  - `BehavioralFingerprint`, `BehavioralPreference`, `InteractionPatternCandidate`, `PreferenceConflict`, `ResponseStyleBlueprint`, `VerbatimExamplePair`, `NegativeMemoryCollection`, `NegativeMemoryRecord`, `BehavioralAnalysisResult`.
- **Behavioral Fingerprinting (`core/behavior/behavioralFingerprint.ts`)**:
  - Extracts observable, task-relevant preferences, distinguishes `conversation-specific` vs `reusable-candidate`, detects interaction patterns as `heuristically-inferred`, and resolves preference conflicts while preserving conflicting evidence.
- **Response Style Blueprint (`core/behavior/styleBlueprint.ts`)**:
  - Selects verbatim Q&A pairs, accepted examples (never assuming silence means approval), and corrected examples with improvement instructions.
- **Negative Memory Engine (`core/negative-memory/negativeMemoryEngine.ts`)**:
  - Tracks rejected ideas, prohibited changes, unsuccessful fixes, and distinguishes `rejected` from `postponed`.
- **Privacy Control (`core/behavior/behaviorEngine.ts`)**:
  - `analyzeBehaviorAndNegativeMemory` supports `excludeBehavioralContext` to omit behavioral context on user request.

## Implemented in Phase 6

- **Session State & Reference Types & Schemas (`types/sessionState.ts`, `schemas/sessionState.ts`)**:
  - `ConversationState`, `StateTaskItem`, `ContextTimeline`, `ContextTimelineEntry`, `ConversationalReferenceIndex`, `ReferenceResolutionEntry`, `DetailedSessionCheckpoint`, `SessionStateResult`.
- **Conversation State & Timeline (`core/session-state/conversationStateEngine.ts`)**:
  - Parses ordered plans, tracks task statuses (`active`, `completed`, `claimed-complete-by-assistant`, `pending`, `deferred`, `blocked`), and preserves source message order without inventing timestamps.
- **Conversational Reference Resolver (`core/references/referenceResolver.ts`)**:
  - Resolves follow-up phrases (`next`, `continue`, `that file`, `this function`, `the previous error`, `the same approach`, etc.) to candidate targets and marks ambiguity.
- **Session Checkpoint (`core/session-state/sessionStateEngine.ts`)**:
  - `buildSessionStateAndCheckpoint` produces a structured `DetailedSessionCheckpoint` with evidence links.

## Implemented in Phase 7

- **Compiler Types & Schemas (`types/compiler.ts`, `schemas/compiler.ts`)**:
  - `ContextCompilerInput`, `CompiledContextOutput`, `CompilationMode` (`full-continuity`, `raw`, `focused-continuity`, `custom`), `CompilerFormat` (`markdown`, `plain-text`), `CRP_PROTOCOL_VERSION = 'CRP v1.0'`.
- **Context Rehydration Protocol (`core/protocol/crpProtocol.ts`)**:
  - `CRP_INITIALIZATION_INSTRUCTIONS`, `SOURCE_ASSISTED_CHECKPOINT_TEMPLATE`, and `wrapImportedContentSafely` using dynamic safe fences and header neutralization.
- **Context Compiler (`core/compiler/contextCompiler.ts`)**:
  - `compileContextPrompt` generates deterministic CRP v1.0 prompts with all 14 sections (`A`–`N`), budget-aware omission in `focused-continuity` mode, privacy exclusion for behavioral sections, token estimation, and SHA-256 `contentIntegrityHash`.

## Implemented in Phase 8

- **Session & Delta Types & Schemas (`types/session.ts`, `schemas/session.ts`)**:
  - `LogicalSession`, `SessionDelta`, `SessionMergePreview`, `TransferResult`, `TransferMode`.
- **Dexie Local Session Store (`core/storage/sessionStore.ts`)**:
  - IndexedDB persistence via Dexie.js (`createSession`, `getSession`, `listSessions`, `saveSession`, `deleteSession`, `resetSession`, `exportSessionPackage`, `importSessionPackage`).
- **Context Delta & Deduplication (`core/delta/deltaEngine.ts`)**:
  - Idempotent re-import deduplication, legitimate repeated message preservation, and recursive `CRP v1.0` prompt filtering.
- **Session Teleportation (`core/session-state/sessionTeleportation.ts`)**:
  - `importConversationIntoSession`, `previewBranchMerge`, and `generateTransferPackage` (`full-session`, `incremental-delta` with base-version check, `checkpoint`).

## Implemented in Phase 9

- **Token Management (`core/tokenization/tokenManager.ts`)**:
  - `estimateTokens` (`heuristic-chars-per-token-4`) with configurable destination limits, reserved output budget, oversized warnings, and `splitPromptIntoParts`.
- **Privacy & Redaction (`core/privacy/privacyEngine.ts`)**:
  - `redactSensitiveText` detects likely API keys, tokens, passwords, DB connection strings, private keys, and credential URLs without mutating original records.
- **Context Integrity Validator (`core/integrity/integrityValidator.ts`)**:
  - `validateConversationIntegrity` verifies schema, message order, duplicate IDs, content hashes, and distinguishes `structurallyValid` from `historicallyComplete`.

## Implemented in Phase 10

- **End-to-End Pipeline Orchestrator (`core/compiler/pipelineOrchestrator.ts`)**:
  - `runContextOSPipeline` connects Capture, CIR, Context DNA, Behavioral Fingerprinting, Negative Memory, Session State, Integrity Validation, Privacy Redaction, Token Estimation, and CRP v1.0 Compilation.
- **Compact Popup UI (`entrypoints/popup/App.tsx`)**:
  - 400px Linear/Raycast-inspired popup with Generate Context, Copy Context, Transfer Mode selection, secret redaction & behavior exclusion toggles, token/message reporting, and Workspace/Settings navigation.
- **Full Workspace Inspector (`entrypoints/workspace/`)**:
  - Multi-tab inspection UI for Prompt Preview (with search and `.md`/`.txt`/`.json` export), Transcript, Context DNA & Decisions, Behavior & Negative Memory, State & References, and Integrity & Tokens.

## Deferred / Not Yet Implemented

- Live webpage DOM extraction for Claude, Gemini, Perplexity, DeepSeek, and ChatGPT (deferred until authorized, platform-permitted content script adapters).
- Conversation Intermediate Representation (CIR) enrichment, Context DNA, Behavioral Fingerprinting, Negative Memory, Decision Ledger, Session State, Reference Resolver, Context Compiler, Rehydration Protocol, Delta Engine, Integrity Validator, Privacy Scrubber, Tokenization, Dexie IndexedDB storage, Export, and Continuity Benchmark (`core/*`, `templates/`).

## Known Limitations

- **Generate Context** remains disabled in the popup until the Context Compiler and upstream continuity engines are built.
- HTML-to-Markdown conversion (`convertHtmlToMarkdown`) relies on `DOMParser` and runs in extension UI/DOM contexts (throwing `HtmlConversionError` if invoked inside a DOM-less service worker).
- Markdown and pasted-text imports report `completenessVerified: false` because those formats lack a structural turn manifest.

## Next Steps

- Proceed to Phase 3 per user direction (e.g., Conversation Intermediate Representation, Dexie IndexedDB persistence, or Context DNA extraction).


## Milestone 8B–8G integration batch — verification pending

The source batch connects explicit local imports (8 MiB UTF-8 cap and selected-envelope isolation), saved defaults, per-generation budget/format/request overrides, Popup/Workspace session panels, guarded raw backup replacement, session transfer controls, extra inspection tabs, CSS theme preferences, lazy pipeline/session loading, and Chrome session-storage handoff. Added regression and E2E cases. No new manifest permissions or dependencies. The full post-batch test/build/browser results are not yet available. Previous historical phase statuses below do not imply these new changes are verified.

Remaining: true branch-scoped state/merge and historical snapshots, cross-model evaluation, actual bundle/latency/accessibility measurements, stronger destination-base identity, and other Phase 14 requirements.

## Milestone 8 verification and core correctness batch (Milestones 1–5)

Baseline `3707429b99bdab2452dc7f7376944d2b3bd314e2`: developer-reported typecheck passed, ESLint 0 errors / 2 React Refresh warnings, Vitest 383/383 in 32 files, production Chrome MV3 build (1.76 MB; largest chunk 1.08 MB), and Playwright 1/1. Full manual workflow/accessibility checks remain open.

Core correctness source changes: explicit source association for pasted/Markdown transcripts; revision-aware evidence and revision payload identity; canonical source-key matching; preservation/reactivation of previous message revisions; actual changed task/decision/preference/artifact comparison; branch-attributed preview; prior-state reference replay with bounded work and explicit unresolved reason; conservative task transitions and chronological event attribution; fuller active-revision metadata and working-state compiler serialization. Marker-only CRP suppression is deliberately replaced with exact locally supplied prompt matching. No automatic verified-package registry is connected, and unrecognized historical prompts are preserved rather than deleted.

New regression suite `tests/unit/coreCorrectness.test.ts` contains 16 cases. One prior recursive-marker test is updated to require preservation rather than silent deletion. Ten dependency-free smoke cases passed against compiled production core modules. Limited strict TypeScript checks covered dependency-free modules and the compiler with a temporary declaration for the missing tokenizer package; this is not full project typecheck. Full post-batch npm and Playwright execution is pending on the developer's machine (dependency registry unreachable in the preparation environment). No status upgrade to fully verified is claimed.

Remaining core limitations: CRP v2 envelope and persistent exact-package registry, destination-session identity and authenticated base compatibility, true branch-local history/merge and ancestry, historical revision snapshots, comprehensive record-level removals/error-resolution deltas, non-English and broader heuristic accuracy, complete compiler serialization/parity and real performance measurements. Explicit association of text/Markdown with an identifier assumes unchanged turn positions; do not use the same identifier for unrelated or reordered histories. Existing stored IDs remain readable; newly extracted category/revision identities can differ from legacy derived IDs on recomputation. No mandatory server, AI API or host permission added.


## Batch 3 — security and explicit user-selected import (source prepared)

Verified baseline: commit `a97cbf33ef8b78d2909596957789c2268d0ec8f4`, developer-reported 399/399 tests across 33 files, typecheck/build passed, ESLint zero errors/two warnings, Playwright 1/1.

This batch introduces the native selected-text menu, review-first Workspace route, distinct `user-selection` capture provenance, deny-by-default automatic live capture, bounded/serialized handoff redemption, retained visible ChatGPT source projection, sanitized direct-import JSON errors, queued settings payload snapshotting, and extraction of budget helpers into a non-component module. Adds ten unit tests and four runtime integration tests plus Chrome manifest and handoff E2E assertions. Full post-batch verification remains pending. Provider-specific automatic DOM extraction is externally constrained and has not been enabled.

## Batch 4 — Final acceptance and release candidate (source prepared)

Source baseline `6e14b73031891ff16edf2f48da7494443deb3c63` (developer reports 413/413 tests after the privacy-filtered raw-source test correction; last reported typecheck/lint passed, zero warnings; final build/E2E not supplied for this commit).

Acceptance changes: validate supported block hashes and message/revision parent cycles; validate incoming CIR before session import and restored message records before replacement; reject invalid stored message collections before compatible session transfers; distinguish cancelled restore from successful restore. Strengthen the original seven-message scenario; add nine broader acceptance tests covering independent imports, decisions, tasks, preferences, failure memory, transfer finalization, backup revisions, tampering, reset and missing attachments. Expand installed-Chrome coverage with a second test for raw/redacted downloads, persistence, cancelled/confirmed restore and version compatibility. Add `scripts/check_release.py` for static manifest/entrypoint and artifact size/hash inspection.

No new permissions or dependencies. The npm cache was incomplete in the preparation environment. Full typecheck, ESLint, Vitest, production build, Playwright, native selection manual checks, actual artifact measurements and accessibility verification are pending on the developer machine. Expected suite: 422 tests / 35 files; 2 Chrome E2E tests. Counts are predictions until executed. CRP 2.0, authenticated destination identity, true branch isolation, historical snapshots, complete record deltas and empirical cross-model results remain open; this batch is a release-candidate acceptance pass, not full specification completion.

## Batch 5 — Benchmark study implementation (source prepared)

Baseline commit `0ebbb5179dde6bcd691a1dfe59ce4d21780bbc96`: developer reported 422/422 tests in 35 files, zero TypeScript/ESLint errors and warnings, successful production build, Chrome E2E 2/2 and static manifest inspection passed. Bundle 1,788,242 bytes, largest chunk 1,087,463 bytes.

Added a matched study runner, expanded synthetic dataset, local input measurements, human-reviewed scoring and strict validation, separate incremental probe, and reproducible local reports. See `docs/BENCHMARK_STUDY.md`. Eight new regression tests are intended (430 tests/36 files); full developer verification and study generation remain pending. Cross-model evaluation is **unevaluated** until actual model responses are reviewed. Completion of the five delivery batches is not completion of every requirement.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

## Real-world continuity correction — source prepared

Baseline `80d64ac4f01fe31fb13ad30bf46f177b139ef28e`: developer reported 441/441 tests, 37 files, 2/2 Chrome E2E, zero lint/type errors, production manifest validation and successful profiling. Manual selected-text capture of a long academic chat produced one UNKNOWN message. Full transfer continued the topic in one destination trial; Focused mode exceeded a 7,040-token budget with 82,398 estimated tokens. See `REAL_WORLD_CONTINUITY.md` for correction scope, limits and verification gates. New regression suite contains 14 cases; expected total 455 tests across 38 files, pending dependency-backed execution. No new browser permissions or dependencies. No live provider scraping enabled.

## Product validation batch — source prepared

Baseline `25648db4c908afac46962f2b816324883fd878e6`: developer reports 455/455 tests, 38 files, 2/2 Chrome E2E, zero type/lint errors and successful static release check. Academic Focused manual continuation succeeded with 7,033 of 7,040 tokens; roles remained unknown. See `PRODUCT_VALIDATION.md` for the new explicit structured clipboard/file workflow, Workspace copy, exact failed-candidate deduplication, stage profiling, synthetic multi-hop tests and external validation gates. Expected 466 tests/40 files; full dependency-backed verification pending. No live provider extraction enabled.

## Context intelligence correction (prepared)

See [CONTEXT_INTELLIGENCE_CORRECTION.md](CONTEXT_INTELLIGENCE_CORRECTION.md) for the post-migration defects, corrective implementation, narrow scope and verification gates. Baseline `d0c41ca`: developer reported 466 passing tests and two passing Chrome E2E tests. Fifteen new regressions; full dependency-backed validation pending. No provider automation or new permissions.

## Production preparation — source prepared

Baseline `9974df5c810be7b430d6f5e337ab58fa190bc25a`: developer reports 481/481 tests, 2/2 E2E and corrected saved-session validation. Added local export selector, capture UX, incognito prohibition, stricter artifact checks, deterministic release ZIP tooling and store draft. Ten Python tool tests executed; expected 483 Vitest tests/42 files pending. See `RELEASE_PREPARATION.md`. Provider DOM capture remains disabled; final browser/dependency/packaging and store gates are open.


## Final launch preparation

Baseline `498f3b4`: user-reported 483 Vitest, 2 browser and 10 Python checks passed. This batch adds keyboard-focusable preview regions, reflow and focus styling, a synthetic installed-browser launch check with screenshot capture, and public policy/support URL guidance. New-build execution, manual accessibility review, account verification, submission, approval and provider authorization remain gates. See `FINAL_LAUNCH_GATE.md`.
