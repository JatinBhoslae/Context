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


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

### Focused partial-message exports (CRP v1.0 extension)

`partialMessageIds` identifies included IDs whose portable representation is incomplete. Section B lists a partial-message count; section L explicitly identifies incomplete message revision, offset basis and selected UTF-16 ranges. Ranges are measured in the normalized text, or the whole-message privacy-filtered normalized text when redaction is enabled. Source metadata outside the excerpt is omitted from that partial entry. Full and raw modes remain complete for the requested active-path messages. This is loss-aware lexical selection, not semantic compression; unknown speakers remain unknown. No destination-model correctness is guaranteed. Existing CRP 2.0 structured transfer is unchanged.
