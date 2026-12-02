# Security & Privacy Architecture

## Core Security Guarantees

1. **Local-First Execution**: All extension logic runs locally inside Chrome MV3 extension pages and the background service worker. No backend server, cloud database, or external AI API is used.
2. **Minimal Permissions**:
   - Declared Manifest V3 permissions: `["storage", "contextMenus"]`. The additional permission is solely for the explicit selected-text context-menu command.
   - Host permissions: None (`host_permissions` omitted).
   - No `<all_urls>` host grants, `cookies`, `webRequest`, `tabs`, `scripting`, `activeTab`, or background tab polling.
3. **Strict Content Security Policy**:
   - `extension_pages`: `"script-src 'self'; object-src 'self';"`
   - No remote executable scripts, `eval`, or `unsafe-inline` scripts.
4. **No Credential or Hidden Instruction Harvesting**:
   - ContextOS is prohibited from reading authentication cookies, session tokens, localStorage/sessionStorage auth secrets, or hidden internal platform system prompts.
   - `importers/chatgptExportImporter.ts` omits recognized internal/hidden nodes (explicit hidden flag, system/developer role, analysis channel, thoughts content type) from normalized turns and the retained source projection; arbitrary message metadata is not copied. This is a bounded heuristic/structural filter, not proof that all sensitive content is excluded.
5. **Runtime Boundary Validation**:
   - All messages received by the background service worker (`handleRuntimeMessage`) and all records read from `chrome.storage.local` (`loadSettings`) are validated at runtime with Zod (`schemas/extension.ts`).
   - Corrupted storage records fail explicitly with `SettingsStorageError` / `STORAGE_ERROR` rather than silently coercing invalid state.
6. **Untrusted Content Rendering (Upcoming Phases)**:
   - When conversation capture and preview rendering are introduced in later phases, captured DOM/HTML content must be sanitized and rendered safely without `dangerouslySetInnerHTML` or script execution.


## Milestone 8 integration boundaries (historical checkpoint)

All imports, session backups, prompts and handoff data remain local. File reads accept supported extensions, UTF-8 and bounded size. Multi-conversation export selection isolates the selected envelope before capture. Raw source remains sensitive, including original imported metadata. No guarantee of exhaustive secret detection. Session backup replacement is explicit and checks the existing version/timestamp within a transaction. Raw backup restore/export and unredacted clipboard/transfer exports require review. Redacted session reports cannot be restored as canonical backups. Session storage handoff uses an opaque URL token and logical expiration; remove on consumption; abandoned data may remain in browser-session memory. Browser page authorization and no-host-permission policy are unchanged.

Historical limitations: logical session identity/version checks do not establish destination authenticity; no security certification; branch correctness is not established. The new selection batch introduces serialized redemption through the background worker as described below.


## Batch 3 — selected text and local handoff security (source prepared)

- The browser context-menu event supplies the explicitly selected text. No content scripts, page DOM traversal, cookies, site storage, background browsing, private API requests, automatic clipboard reads or AI-provider network requests are added. Editable fields, subframes and incognito selections are refused by this path. URL is checked only for the permitted HTTP(S) scheme; page URL, title, tab ID and provider identity are not stored in the selected-text source.
- Only a trusted top-level Workspace runtime sender may redeem a handoff UUID. The background worker serializes claims and removes the record before returning validated content. Tokens have five-minute logical expiration and each serialized source is limited to 1 MiB. Expired/invalid records are cleaned on a later creation or redemption; this is not guaranteed timed deletion. The token is not cryptographic destination authentication, and a trusted extension page with direct session storage access remains trusted.
- ChatGPT retained source is now a visible-message projection, not the original export bytes. The source file itself is untouched. Previous saved sessions/raw exports are not retroactively sanitized. Generic imports and explicitly supplied raw source may contain sensitive information, so review and mandatory raw export confirmations remain important.
- Automatic third-party DOM extraction remains disabled until provider authorization and adapter validation are established; see [CAPTURE_POLICY.md](CAPTURE_POLICY.md). Native context-menu use is not a blanket assurance of permission on all websites.
- Browser event registration, permission changes, native menu operation and full regression tests remain unverified in the preparation environment.

## Acceptance candidate integrity gates

Before session restore, verify the schema and known message/block hashes, message order, parent/revision relationships, and delta session/version bounds. Incoming CIR is checked before a session import, and compatible transfer generation checks stored message integrity. These checks detect supported accidental corruption, not adversarially recomputed hashes, and do not authenticate derived state, arbitrary metadata or destination identity. A rejected backup does not overwrite the existing session. `scripts/check_release.py` checks the built manifest and reports file sizes; it is not a penetration test.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

### Reviewed selections and partial excerpts

Speaker review accepts only explicit user/assistant labels on validated non-overlapping selections in the local extension textarea; no provider DOM or private endpoint is inspected. Source identity remains unattributed to a provider. Whole-message privacy filtering precedes excerpt slicing to reduce boundary-related secret leakage, with the existing final redaction pass still applied. Final-pass findings do not count prefiltering; redaction remains heuristic. Oversized clipboard transfers are blocked and Workspace prompt downloads require explicit inspection confirmation when oversized. Partial prompt copy/download requires acknowledgement of omitted context. The original local source remains available and may contain sensitive data.

### Production security review

See [release security review](RELEASE_SECURITY_REVIEW.md) for the scoped review, controls, gaps and remaining browser/dependency checks. Production manifest prohibits incognito; no new permissions. Local export selector uses bounded reads and exclusive output. Static artifact inspection and packaging are not security certification.
