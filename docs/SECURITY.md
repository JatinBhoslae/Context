# Security & Privacy Architecture

## Core Security Guarantees

1. **Local-First Execution**: All extension logic runs locally inside Chrome MV3 extension pages and the background service worker. No backend server, cloud database, or external AI API is used.
2. **Minimal Permissions**:
   - Current Manifest V3 permissions: `["storage"]` only.
   - Host permissions: None (`host_permissions` omitted).
   - No `<all_urls>`, `cookies`, `webRequest`, or background tab polling.
3. **Strict Content Security Policy**:
   - `extension_pages`: `"script-src 'self'; object-src 'self';"`
   - No remote executable scripts, `eval`, or `unsafe-inline` scripts.
4. **No Credential or Hidden Instruction Harvesting**:
   - ContextOS is prohibited from reading authentication cookies, session tokens, localStorage/sessionStorage auth secrets, or hidden internal platform system prompts.
   - `importers/chatgptExportImporter.ts` explicitly skips nodes marked `is_visually_hidden_from_conversation: true` and records `HIDDEN_SYSTEM_NODE_SKIPPED` without capturing hidden internal instructions.
5. **Runtime Boundary Validation**:
   - All messages received by the background service worker (`handleRuntimeMessage`) and all records read from `chrome.storage.local` (`loadSettings`) are validated at runtime with Zod (`schemas/extension.ts`).
   - Corrupted storage records fail explicitly with `SettingsStorageError` / `STORAGE_ERROR` rather than silently coercing invalid state.
6. **Untrusted Content Rendering (Upcoming Phases)**:
   - When conversation capture and preview rendering are introduced in later phases, captured DOM/HTML content must be sanitized and rendered safely without `dangerouslySetInnerHTML` or script execution.


## Milestone 8 integration boundaries (unverified batch)

All imports, session backups, prompts and handoff data remain local. File reads accept supported extensions, UTF-8 and bounded size. Multi-conversation export selection isolates the selected envelope before capture. Raw source remains sensitive, including original imported metadata. No guarantee of exhaustive secret detection. Session backup replacement is explicit and checks the existing version/timestamp within a transaction. Raw backup restore/export and unredacted clipboard/transfer exports require review. Redacted session reports cannot be restored as canonical backups. Session storage handoff uses an opaque URL token and logical expiration; remove on consumption; abandoned data may remain in browser-session memory. Browser page authorization and no-host-permission policy are unchanged.

Limitations: logical session identity/version checks do not establish destination authenticity; no security certification; cross-context handoff consumption is not an atomic claim; branch correctness is not established.
