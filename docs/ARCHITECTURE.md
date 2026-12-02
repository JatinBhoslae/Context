# Architecture

## Design Principles

- **Local-First & Offline**: All runtime processing executes inside extension pages, service workers, or user-authorized content scripts with zero backend dependencies.
- **Strict Context Separation**:
  - **Popup (`entrypoints/popup/`)** and **Options (`entrypoints/options/`)** handle UI rendering and dispatch typed runtime requests via `utils/messaging.ts`.
  - **Background Service Worker (`entrypoints/background.ts`)** stays minimal, event-driven, and routes validated messages via `utils/backgroundHandler.ts`.
  - **Content Scripts / Adapters (`adapters/`)** are deferred to future phases and isolated from storage/core internals.
- **Runtime Schema Validation**: Every message crossing `browser.runtime.sendMessage` / `onMessage` and every object read from or written to `browser.storage.local` is validated with Zod (`schemas/extension.ts`).
- **No Premature Abstractions**: Future-phase directories exist to lock the modular boundary layout without stubbing fake implementations.

## Modular Directory Structure

| Directory               | Responsibility                                                                     | Status                  |
| ----------------------- | ---------------------------------------------------------------------------------- | ----------------------- |
| `entrypoints/`          | WXT MV3 extension entrypoints (`background.ts`, `popup/`, `options/`)              | Implemented (Phase 1)   |
| `components/`           | Reusable React UI components (`StatusBadge`, `ErrorBanner`, `CaptureImporter`)     | Implemented (Phase 1–2) |
| `types/`                | Strict TypeScript contracts (`extension.ts`, `capture.ts`)                         | Implemented (Phase 1–2) |
| `schemas/`              | Zod runtime schemas (`extension.ts`, `capture.ts`)                                 | Implemented (Phase 1–2) |
| `utils/`                | Typed runtime messaging, storage, and background routing                           | Implemented (Phase 1)   |
| `adapters/`             | `PlatformAdapter` interface, importer adapters, prepared descriptors, and registry | Implemented (Phase 2)   |
| `importers/`            | ChatGPT export, Generic JSON, Markdown transcript, and Pasted Text importers       | Implemented (Phase 2)   |
| `core/capture/`         | Conversation Capture Engine, completeness, duplicate & attachment reporting        | Implemented (Phase 2)   |
| `core/normalization/`   | Turndown + GFM HTML-to-Markdown normalization & fence-safe code extraction         | Implemented (Phase 2)   |
| `core/context-dna/`     | Context DNA extraction & provenance tracking                                       | Reserved (`.gitkeep`)   |
| `core/behavior/`        | Behavioral Fingerprinting Engine                                                   | Reserved (`.gitkeep`)   |
| `core/negative-memory/` | Rejected approaches, mistakes, and corrections                                     | Reserved (`.gitkeep`)   |
| `core/decisions/`       | Decision Ledger                                                                    | Reserved (`.gitkeep`)   |
| `core/session-state/`   | Conversation State Engine & continuation point                                     | Reserved (`.gitkeep`)   |
| `core/references/`      | Conversational Reference Resolver                                                  | Reserved (`.gitkeep`)   |
| `core/compiler/`        | Context Compiler                                                                   | Reserved (`.gitkeep`)   |
| `core/protocol/`        | Context Rehydration Protocol                                                       | Reserved (`.gitkeep`)   |
| `core/delta/`           | Context Delta Engine                                                               | Reserved (`.gitkeep`)   |
| `core/integrity/`       | Context Integrity Validator                                                        | Reserved (`.gitkeep`)   |
| `core/privacy/`         | Local PII/secret scrubbing & boundary enforcement                                  | Reserved (`.gitkeep`)   |
| `core/tokenization/`    | Local token budgeting & chunking                                                   | Reserved (`.gitkeep`)   |
| `core/storage/`         | IndexedDB (Dexie.js) immutable snapshot persistence                                | Reserved (`.gitkeep`)   |
| `core/export/`          | Portable plain-text & Markdown exporters                                           | Reserved (`.gitkeep`)   |
| `templates/`            | Portable context prompt templates                                                  | Reserved (`.gitkeep`)   |
| `tests/`                | `fixtures/`, `unit/`, `integration/`, `e2e/` test suites                           | Implemented             |
| `docs/`                 | Persistent engineering documentation                                               | Implemented             |


## Batch 3 selection and handoff architecture

Browser native selection menu → `utils/selectionCapture.ts` (validate browser-provided selected text) → `utils/workspaceHandoff.ts` / `utils/handoffStore.ts` (bounded session-memory record, opaque UUID) → Workspace → typed `TAKE_WORKSPACE_SOURCE` → `utils/backgroundHandler.ts` (sender/path/frame checks) → serialized `claimHandoff` (remove before returning) → editable source review → existing production compilation pipeline. No provider DOM adapter is enabled. `user-selection` is a distinct capture method and always routes to the text importer, not inferred structured JSON or provider identity.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

## Product validation additions

`core/capture/structuredClipboard.ts` converts explicit marked, detached HTML fragments into schema-constrained generic JSON, preserving supplied roles without claiming provider identity. `components/StructuredPaste.tsx` previews locally; `CaptureImporter` loads it only on request. Workspace copy uses finalized prompt only, not filtered preview, and blocks overflow. Compiler rejects duplicate candidate attempts under the same accepted selection. The optional in-process pipeline observer records stage times and candidate count only for explicitly invoked tooling; no telemetry.

### Production preparation additions

Local developer-side export selection is separate from the browser extension and processes only downloaded ZIP/JSON. The UI may isolate an export envelope before compilation. No new browser permissions or live DOM provider adapter. Incognito prohibited. Release tooling checks the actual built artifact and produces a root-manifest ZIP.
