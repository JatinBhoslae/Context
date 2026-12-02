# Release security and privacy review — scoped source inspection

Baseline: `9974df5c810be7b430d6f5e337ab58fa190bc25a`. Developer reported 481/481 tests and 2/2 installed-Chrome tests before this batch. This is an internal source review, not a penetration test, dependency audit, independent certification or provider/store approval.

## Trust boundaries reviewed

| Boundary | Control observed / change in this batch | Remaining risk or verification |
|---|---|---|
| Browser permissions (`wxt.config.ts`) | Only `storage`, `contextMenus`; no host access, automatic DOM or network interception. Set `incognito: not_allowed`. | Verify actual production manifest and browser behavior. |
| Runtime messaging (`utils/backgroundHandler.ts`) | Browser-supplied sender ID, parsed extension origin and allowlisted internal page; Zod request validation; top-level Workspace only for handoffs. | Browser isolation depends on Chrome. Existing tests are not a comprehensive hostile-extension assessment. |
| Selection/handoff (`utils/selectionCapture.ts`, `utils/handoffStore.ts`) | Explicit text selection; reject editable/subframe/incognito; discard source URL; random token, bounded storage, logical expiry, serialized consumption. | Native browser menu and abandoned record behavior require manual verification. Expiry is not immediate physical erasure. |
| Local export selection (`scripts/select_export.py`, `components/CaptureImporter.tsx`) | Bounded local ZIP member read, no path extraction, no network, explicit index/member, exclusive private output. Workspace can drop unselected envelopes from current input. | Titles and selected raw JSON can contain private data. Memory clearing is not secure erasure. ZIP decompression and JSON parsing are bounded but can still consume significant memory. |
| HTML import (`core/capture/structuredClipboard.ts`) | Detached template; strip executable/hidden/control/media elements and URL/event attributes; role checks; convert to Markdown, render as text. | Does not implement arbitrary CSS visibility or verify speaker identity. Treat all input as untrusted. |
| Privacy (`core/privacy/privacyEngine.ts`) | Heuristic filtering, code-aware cases, redaction before excerpt selection and final serialization; explicit warnings on raw export. | False positives/negatives, local unencrypted raw data, secrets in user exports, unsupported language patterns. Review all outgoing data. |
| Saved sessions (`core/storage/sessionStore.ts`) | Local IndexedDB, transactional updates, bounded observed snapshots, explicit restore/delete; CRP integrity checks. | Integrity hashes are not signatures; OS/browser access can expose local data; downloaded backups persist. |
| Compiled context (`core/compiler`, `core/protocol`) | Imported messages explicitly labeled historical data; evidence links; budget/integrity checks. | Destination model can still follow hostile historical text or misinterpret context. No guarantee of prompt-injection resistance. |
| Release artifact (`scripts/check_release.py`, `scripts/package_release.py`) | Required permissions, incognito, CSP, known entrypoints, local static HTML resources, restricted file names, icon header and deterministic ZIP. | Not a JS/CSS semantic scan; no remote-code certification, CVE evaluation or browser execution here. Verify exact build and dependency tree. |

## Source inspection evidence

Search production source (not minified dependencies) for network APIs, cookie APIs, dynamic evaluation, logging and HTML sinks. The reviewed source search found no explicit `fetch`, `XMLHttpRequest`, `WebSocket`, cookie API, `eval`, `new Function`, or `console` usage in the scanned production directories; the two HTML sinks were detached clipboard parsing and reading normalized HTML. This is a limited literal search and manual review, not proof of absence of network behavior. The selected-export helper is local only and has no network code. No new runtime dependencies or permissions in this batch.

## Developer must complete before submission

1. Run typecheck/lint/Vitest/E2E and Python release-tool tests on the final source, then inspect and package the exact build. Test private browsing unavailable and local capture on a permitted page. Verify keyboard, focus, 200% zoom, light/dark/system themes, cancellation and source clearing.
2. Run `npm audit --omit=dev` and `npm audit` with registry access. Review results and resolve applicable vulnerabilities; do not blindly force dependency upgrades. No dependency vulnerability result is claimed by this review.
3. Inspect DevTools network behavior offline and online for popup/options/workspace and source/session operations. Review the produced manifest and bundled dependency licenses. Inspect final ZIP for accidental user data.
4. Verify deletion/reset, raw-export confirmations and redacted copy; test using synthetic credentials only. Review every external destination's data practices and authorization. No third-party live capture is enabled.
5. Publish and verify the privacy policy and support contact, match store disclosures to actual behavior, then submit through the developer's own dashboard. Store approval remains external.
