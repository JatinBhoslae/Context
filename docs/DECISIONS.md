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
