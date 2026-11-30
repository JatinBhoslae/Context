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
