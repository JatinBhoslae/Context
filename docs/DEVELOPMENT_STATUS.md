# Development Status

**Current Phase**: Phase 4 — Context DNA Extraction Engine  
**Status**: Complete (awaiting Phase 5 instructions)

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

## Deferred / Not Yet Implemented

- Live webpage DOM extraction for Claude, Gemini, Perplexity, DeepSeek, and ChatGPT (deferred until authorized, platform-permitted content script adapters).
- Conversation Intermediate Representation (CIR) enrichment, Context DNA, Behavioral Fingerprinting, Negative Memory, Decision Ledger, Session State, Reference Resolver, Context Compiler, Rehydration Protocol, Delta Engine, Integrity Validator, Privacy Scrubber, Tokenization, Dexie IndexedDB storage, Export, and Continuity Benchmark (`core/*`, `templates/`).

## Known Limitations

- **Generate Context** remains disabled in the popup until the Context Compiler and upstream continuity engines are built.
- HTML-to-Markdown conversion (`convertHtmlToMarkdown`) relies on `DOMParser` and runs in extension UI/DOM contexts (throwing `HtmlConversionError` if invoked inside a DOM-less service worker).
- Markdown and pasted-text imports report `completenessVerified: false` because those formats lack a structural turn manifest.

## Next Steps

- Proceed to Phase 3 per user direction (e.g., Conversation Intermediate Representation, Dexie IndexedDB persistence, or Context DNA extraction).
