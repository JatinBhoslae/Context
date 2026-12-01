# Context Protocol

## Purpose

The Context Rehydration Protocol defines how ContextOS compiles and transfers conversational state into a portable plain-text or Markdown prompt so a destination AI can continue an ongoing session seamlessly.

## Phase 1 Baseline

In Phase 1, the runtime messaging protocol and user-configurable output preferences are established:

- **Runtime Messaging Contract (`types/extension.ts` & `schemas/extension.ts`)**:
  - `GET_STATUS` → returns `ExtensionStatus` (`extensionName`, `version`, `manifestVersion: 3`, `storageBackend`, `offlineReady`, `capturePipelineReady`).
  - `GET_SETTINGS` → returns persisted or default `ExtensionSettings`.
  - `UPDATE_SETTINGS` → validates `PartialExtensionSettings` with `.strict()` Zod schema and updates `chrome.storage.local`.
  - `RESET_SETTINGS` → restores `DEFAULT_SETTINGS`.
- **Portable Output Preferences**:
  - `outputFormat`: `'markdown' | 'plain-text'`
  - `includeEvidenceMarkers`: `boolean` (prepared for separating `Confirmed`, `Inferred`, and `Unknown` items)
  - `strictPrivacyMode`: `boolean`
  - `confirmBeforeOverwrite`: `boolean`

## Upcoming Protocol Specification (Deferred to Future Phases)

Future phases will define and implement:

- **CIR (Conversation Intermediate Representation)**: Immutable normalized turn sequence with timestamps, attachments/code blocks, and source metadata.
- **Rehydration Prompt Structure**:
  - Confirmed Context & Decisions (with evidence provenance)
  - Negative Memory (rejected approaches, past errors, corrections)
  - Behavioral Fingerprint & User Preferences
  - Active Task State, Unresolved References, and Exact Continuation Point
  - Inferred Candidates vs. Explicit Unknowns (never fabricated)

## Core correctness batch compatibility notes

The rendered protocol remains **CRP v1.0**, with the existing A–N section layout. Evidence markers may include the original revision ID. Included transcript messages carry represented attachment, citation, artifact, branch and revision metadata when available; the checkpoint section may include explicit task statuses. Imported content neutralizes role-like markers and more section delimiter variants. This remains defensive formatting, not a security boundary against all prompt injection, and the escaped text is not a lossless reconstruction format (CIR remains the source for original text).

A future versioned envelope must authenticate/validate a locally recognized package and distinguish the original package from appended user requests. Marker-only recursive suppression was removed because it could discard legitimate user text. The exact-known-prompt helper is available but automatic registry/envelope integration and destination base fingerprint validation remain open. Numeric base versions alone do not establish identity.
