# Architectural Decisions

## ADR-001: WXT + Vite + React 19 + Tailwind CSS v4 (Phase 1)

- **Status**: Confirmed
- **Decision**: Use WXT (`0.21.x`) with `@wxt-dev/module-react` and `@tailwindcss/vite` targeting Chrome Manifest V3.
- **Rationale**: WXT provides deterministic MV3 manifest generation, strict entrypoint isolation, native TypeScript path generation (`wxt prepare`), and built-in Vitest integration (`wxt/testing/vitest-plugin` + `wxt/testing/fake-browser`).

## ADR-002: Pin TypeScript to 5.9.x (Phase 1)

- **Status**: Confirmed
- **Decision**: Use `typescript@^5.9.3` rather than TypeScript 7.0.
- **Rationale**: `typescript-eslint@^8.74.0` declares `typescript >=4.8.4 <6.1.0` in `peerDependencies`. Pinning to 5.9.x ensures clean strict type-checking and `strictTypeChecked` linting without peer conflicts.

## ADR-003: Minimal Initial Manifest Permissions (Phase 1)

- **Status**: Confirmed
- **Decision**: Request only `["storage"]` in `wxt.config.ts` with zero `host_permissions` and an explicit CSP (`script-src 'self'; object-src 'self';`).
- **Rationale**: Phase 1 delivers settings persistence, typed messaging, and extension UI. Broad site access or `activeTab`/`scripting` will only be introduced when specific, user-authorized platform adapters are implemented.

## ADR-004: Callback-Style Chrome MV3 `onMessage` Listener (Phase 1)

- **Status**: Confirmed
- **Decision**: Register `browser.runtime.onMessage.addListener((message, _sender, sendResponse) => { void handleRuntimeMessage(message).then(sendResponse); return true; })` in `utils/backgroundHandler.ts`.
- **Rationale**: `@wxt-dev/browser` and `@webext-core/fake-browser` implement Chrome's callback-based `sendResponse` + `return true` async contract rather than promise-returning listeners. Centralizing registration in `registerRuntimeMessageListener()` keeps background wiring and tests identical.

## ADR-005: Strict TypeScript + Zod Boundary Validation (Phase 1)

- **Status**: Confirmed
- **Decision**: Enforce `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noUnusedLocals`, and `noUnusedParameters`, paired with Zod `safeParse` validation on all runtime messages and local storage reads/writes.
- **Rationale**: Prevents silent data corruption and guarantees explicit `RuntimeResponse` error payloads (`INVALID_REQUEST`, `STORAGE_ERROR`, `UNAVAILABLE`, `UNKNOWN_ERROR`).

## ADR-006: Turndown + GFM with Custom Code/Math Preservation (Phase 2)

- **Status**: Confirmed
- **Decision**: Use `turndown` + `turndown-plugin-gfm` (`gfm`) with custom rules (`preserveFencedCodeBlock`, `preserveInlineCode`, `preserveMathNotation`, and math-preserving `escape`) while always retaining `rawHtml` alongside converted Markdown.
- **Rationale**: Default Turndown escaping mangles TeX math underscores/backslashes, and fixed triple-backtick fences break when code snippets themselves contain triple backticks. Retaining `rawHtml` ensures zero silent data loss on potentially lossy DOM structures.

## ADR-007: Honest Completeness Reporting & Prepared Platform Descriptors (Phase 2)

- **Status**: Confirmed
- **Decision**: Every capture returns a `CompletenessReport` (`completenessVerified`, `missingOrUnsupportedContent`, `duplicateRecords`, `unavailableAttachments`, `detectedBranches`, `warnings`). Unstructured formats (Markdown, pasted text) never set `completenessVerified: true`, and `Claude`/`Gemini`/`Perplexity`/`DeepSeek` adapters expose prepared capability descriptors (`supportsLiveDomExtraction: false`) without private API or token access.
- **Rationale**: Upholds strict truthfulness and minimal permissions without fabricating completeness guarantees or bypassing platform boundaries.


## Milestone 8 application integration decisions

- Keep settings v1 and fail closed on unavailable settings rather than assume privacy preferences. Page overrides are local to the page.
- Require explicit selection for multi-conversation arrays; reserialize only the selected envelope for CIR retention. Keep raw single-conversation source unchanged. Limit text input to 8 MiB and session backups to 32 MiB.
- Use Dexie transactions for session import, reset, rename, and backup replacement; replacement requires explicit approval and matching existing version/timestamp. Version history is metadata, not restorable snapshots.
- Keep raw backup and redacted report separate. Never claim a redacted report is a valid canonical backup. All unredacted clipboard/download confirmations remain mandatory.
- Explicit raw handoff uses Chrome session storage, a random token, 1 MiB limit and five-minute logical expiry. No raw data in URL; remove when consumed. Unconsumed entries may remain in memory until browser restart.
- Evidence markers are optional source-message references; assertion and decision status labels remain visible. Referenced messages may not be included in a budget-limited prompt.
- Dark/light/system are rendered using shared CSS. Lazy load compilation and session code; measure actual chunk size and runtime before claiming optimization.

## Core correctness batch — conservative identity and temporal evidence

- Retain stored canonical message IDs on source-key matches. Separate active revision from revision history, compare represented payloads, remap added-message parents and reject conflicting version IDs. Derived revision qualifiers now include attachment/artifact/citation metadata. Stored previous revisions are not rewritten in place.
- `CaptureInput.conversationId` may explicitly associate a pasted transcript or a Markdown transcript without its own source ID. Positional turn IDs are not a reliable identity when turns are inserted, deleted, or reordered. Do not infer association from a similar title or conversation content.
- Add optional `sourceVersionId` for evidence; legacy records remain readable. Category-qualified derived IDs avoid collisions between dimensions and technical categories. Existing IDs may change on recomputation, so old delta history is not presented as fully migrated.
- Prefix replay uses earlier captured active revisions, not historical revision snapshots. Replay is limited to 100,000 cumulative message-visits and 32 MiB of cumulative character-work for stateful references; over-limit candidates remain unresolved with a reason.
- CRP-looking headings alone must never authorize removal of a message. The pure dedup helper can exclude a whole exact locally known prompt supplied by the caller; production session imports do not yet maintain a trusted registry. A prompt plus a new user request is retained.
- A branch merge preview compares attributed source and target histories without applying a merge. Unknown legacy attribution is flagged for review. Session-wide reconstruction remains distinct from branch-local ancestry and version history.
- Preserve full captured style examples with acceptance/correction labels and explicit working task status. Metadata references do not imply attachment bytes are available; token budgets remain enforced through the existing compiler selection/finalization policy.


## Batch 3 security and capture decisions

- Use a browser-native selected-text menu (`contextMenus`) instead of adding `activeTab`, `scripting` or host permissions. Require manual selection and review; retain no page URL or title. Automatic live DOM capture stays disabled pending explicit provider permission, not a user-overridable checkbox.
- Retain a projected ChatGPT source from the captured visible-message records, not original JSON bytes; omit recognized internal/hidden payloads and opaque provider message metadata. This changes raw-source fidelity by design. Existing persisted sessions and backups are not rewritten.
- One service-worker queue serializes handoff claims; only a trusted Workspace runtime sender may claim. Strict UUIDs, size checks and a finite expiration protect the temporary handoff. Later creation cleans expired records; no background timer is promised.
- Preserve independent saved strict-privacy and redaction preferences. Mandatory local-only and capture restrictions apply regardless; raw export confirmations remain independent.

## Batch 4 — Acceptance integrity boundaries

- Check incoming CIR integrity outside the IndexedDB transaction and verify restored message hashes before the atomic replacement check. Hashing inside a Dexie transaction risks premature transaction closure during WebCrypto waits.
- Reject cyclic parent and revision graphs using iterative linear traversal. Verify plain-text, Markdown, code and artifact block hashes using the existing CIR builder's encoding; other block types do not have an established hash recipe here.
- Do not change the existing backup schema or claim authenticity from unkeyed hashes. Do not silently rewrite imported data or reset stored sessions on a failed check.
- Keep the previous `CRP v1.0` contract and explicit selected-text workflow. Final acceptance coverage is not a substitute for real model evaluation or permission to enable automatic provider extraction.

## Batch 5 — benchmark protocol decisions

- Use fixed curated summaries rather than calling an external summarizer. No new dependencies or AI network calls.
- Use production pipeline full/focused and real session checkpoint transfers. Incremental has a separate base-aware probe; never compare only delta tokens against a standalone full prompt.
- Score human-reviewed semantic answers, not keyword presence. Missing/unreviewed rows remain missing. Report matched question/model/trial groups and separate input/output tokens.
- Keep exact prompts, hashes, dataset version and responses in an ignored local directory. Seeded job order does not imply byte-for-byte prompt reproducibility; metadata timestamps/session IDs can vary.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

## Real-world selected-text correction

Preserve raw source and unknown speaker attribution rather than inventing turns. Explicit user-reviewed ranges are local UTF-16 spans with validated non-overlap. Focused mode may use marked, chronologically ordered excerpts of oversized assistant/unknown mandatory messages and relevant optional messages; the latest user request remains whole. Required structured sections remain mandatory and genuine overflow is reported. Privacy filtering precedes excerpt slicing, and the final output is still measured and hashed. Older user questions are unverified unless they are in the latest user turn; this is not automatic answer-resolution detection. Academic prose is not a software-error log merely because it contains the word “error.” Do not introduce new live capture or broad permissions to compensate for flattened browser selection.

## Product validation decisions

Use explicit supplied role markers rather than guessing speaker identity or extracting provider DOM. Review clipboard fragments before replacing source; reject ambiguous markup. Optimize only duplicate rejected candidate evaluations under identical accepted state, retaining exact final token checks. Keep actual model evaluation separate from synthetic migration regression. Ignore benchmark backup folders; previously tracked files require explicit untracking.

## Post-migration corrective decision: preserve source, qualify derived records

- Preserve original normalized turns and evidence; rebuild the active checkpoint using explicit chronological user task changes.
- Separate recognized current/rejected technology choices from mere artifact mentions and expose narrow contradictory-state warnings rather than silently choosing a winner.
- Keep redaction enabled by default; only exempt narrowly recognized nonliteral code expressions, never general quoted credential values. The heuristic remains imperfect.
- Keep the existing schema and local-first capture model. See `CONTEXT_INTELLIGENCE_CORRECTION.md` for verification and limitations.

### Production capture and release decisions

Keep the permission boundary (`storage`, `contextMenus`) and disable incognito. Automate selection from explicitly downloaded local exports rather than provider-page extraction until specific authorization exists. Keep source selection/clearing explicit. Package only a statically inspected production artifact, not the source tree. Store publication remains a separate verified developer action.


### Initial launch decision

Freeze major features for 0.1.0. Keep current permission boundary and use public GitHub policy/support pages, with a separately verified private developer contact. Generate store screenshots from a fresh installed extension and synthetic conversation only; never fabricate screenshots. Prefer unlisted pilot if available. No provider adapter until specific permission is established.
