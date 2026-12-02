# ContextOS

**ContextOS** is a local-first Chrome Manifest V3 browser extension built with WXT, React, TypeScript (strict mode), Tailwind CSS, Zod, and Dexie.js. It preserves and reconstructs conversational state across AI platforms without acting as an ordinary transcript dumper or lossy summarizer.

## Features

- **Local-First & Offline**: All parsing, Context DNA extraction, behavioral fingerprinting, negative memory, state reconstruction, and prompt compilation run locally in the browser. Zero external AI APIs, cloud databases, or telemetry.
- **Canonical Intermediate Representation (CIR v1)**: Deterministic SHA-256-derived identities for conversations, messages, versions, content blocks, attachments, and citations.
- **Context Rehydration Protocol (`CRP v1.0`)**: Structured 14-section portable prompt (`[A]`–`[N]`) with fence-safe escaping and post-redaction SHA-256 integrity hashing.
- **Session Teleportation & Delta Engine**: Maintain one logical session across multiple AI conversations (`ChatGPT → Claude → Gemini`) with IndexedDB persistence, idempotent re-imports, and branch conflict previews.
- **Privacy & Token Management**: Local heuristic secret redaction (`exportRedactedCIRJson`, `exportRawCIRJson`) and unified `TokenBudgetConfig` reporting.
- **Conversation Continuity Benchmark (CCB)**: Local evaluation framework with 5 baselines, 7 ablation modes, blind evaluation sheets, and deterministic + human scoring (currently **implemented, unevaluated** against live destination models).

## Supported Input Methods

- Pasted conversation transcripts
- Markdown transcripts (`.md`) and plain text (`.txt`)
- ChatGPT `conversations.json` export
- Generic structured JSON
- Explicitly selected text, using Chrome's **Send selected text to ContextOS** context menu on pages where this use is permitted.

> Automatic live DOM extraction remains disabled (`supportsLiveDomExtraction: false`). The selection workflow passes only browser-provided user-selected text into Workspace for review; it does not read a page's DOM, use site APIs, or retrieve a complete conversation. Manifest permissions are `storage` and `contextMenus`, with no host permissions. Use official provider export/copy facilities when selection is unavailable or not permitted. See [capture policy](docs/CAPTURE_POLICY.md).

## Installation & Usage

```bash
npm install
npm run build
```

1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select `.output/chrome-mv3`.
3. Open the ContextOS popup, paste or import a conversation, click **Generate Context**, and **Copy Context** into a destination AI.
4. For multi-conversation JSON, choose one conversation explicitly. Only that conversation is retained in the compiled CIR; source JSON is reserialized for selection. Import accepts UTF-8 JSON, Markdown and text up to 8 MiB.
5. Open Settings to save defaults (mode, output format, token budget, privacy and appearance). Reopen Popup or Workspace to load the saved defaults; page-level overrides do not change saved settings.
6. Use Workspace or Popup's **Manage saved sessions** panel to create, rename, import a compiled conversation, generate a transfer, and manage local backups. A redacted session report is not a restorable backup. Raw backups and unredacted transfers require review and confirmation.
7. **Send source to Workspace** is an explicit raw-source handoff via temporary Chrome session storage (1 MiB, five-minute logical expiry; expired records are purged on a later handoff or cleared on browser restart). No source content is placed in the URL.

8. Select only conversation text you are allowed to transfer, right-click **Send selected text to ContextOS**, review the resulting Workspace input and speaker labels, then choose **Compile Context**. No automatic compilation or clipboard write occurs. Plain-text selections may be incomplete. The official ChatGPT export importer now retains a visible-message source projection rather than original export bytes, omitting recognized hidden/internal nodes and arbitrary provider metadata.

**Verification note:** At commit `a97cbf3`, the developer reported 399/399 unit/integration tests, 33 test files, a successful build and Playwright 1/1. The security and selection batch requires fresh verification. Automatic DOM capture remains disabled. Branch-scoped historical reconstruction and the broader corrective roadmap remain incomplete.

## Development & Verification Commands

```bash
npm run format:check # Verify Prettier formatting
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run lint         # ESLint strictTypeChecked
npm test             # Run Vitest unit & integration tests
npm run build        # Build production Chrome MV3 bundle
npm run zip          # Package .output/contextos-0.1.0-chrome.zip
npm run test:e2e     # Run Playwright Chrome MV3 E2E test
```

### Release candidate verification

After building, run `python3 scripts/check_release.py` for local manifest and artifact-size inspection. Run the unit/integration and Chrome E2E suites and follow [the release checklist](docs/RELEASE_CHECKLIST.md) before distribution. See [current limitations](docs/KNOWN_ISSUES.md); the benchmark remains unevaluated against real destination models.

## Reproducible continuity evaluation (offline)

See [Benchmark Study](docs/BENCHMARK_STUDY.md). `CCB_MODELS='your-model-version' npm run benchmark:prepare` generates six matched prompt conditions, response templates, and a separate base/delta transfer probe in ignored `benchmark-results/`. `npm run benchmark:report` reports actual reviewed responses only. No destination-model results are bundled or claimed.


### Consolidated A–F corrective update

See [the current implementation and release ledger](docs/CONSOLIDATED_CORRECTIVE_RELEASE.md). CRP v1.0 remains supported; Workspace includes experimental CRP 2.0 full and fingerprint-matched delta transfer. Prior observed session versions may be retained locally (bounded 12 snapshots / 8 MiB). Archive branches do not participate in active inference. Exact locally recorded full request-free prompts are omitted only by explicit opt-in. No external model evaluation or universal capture is claimed.

### If selected text loses speaker labels or exceeds a budget

For a long conversation, prefer a supported structured JSON export. The browser's selected-text menu may flatten the entire chat. In Workspace, expand **Review selected-text speakers**, highlight a turn in the local review textarea and mark its actual speaker; unmarked nonempty spans stay unknown. Explicit copied `You said:` / `ChatGPT said:` labels can also be parsed. Focused Continuity may now retain clearly marked excerpts from oversized messages rather than exporting the entire block. Review omissions and token budget before transfer. No automatic full-chat capture is enabled. See `docs/REAL_WORLD_CONTINUITY.md`.

### Product validation update

Use **Import rich clipboard (optional)** to review explicitly marked turns, or import role-marked local HTML. Clipboard/file fragments are not verified provider history. Workspace supports **Copy compiled context** with budget and privacy safeguards. See [Product Validation](docs/PRODUCT_VALIDATION.md) for development and repeated-migration experiments, fixtures and staged profiling. Live provider extraction remains disabled.

### Production preparation

Use the local official-export selector for a downloaded ZIP or JSON: `python3 scripts/select_export.py <export>` lists conversation indices; add `--index N --output selected.json` to create one local file. Import it in Workspace. Multi-conversation imports now support title search and **Keep only selected conversation**; clear the current source with confirmation. Incognito is disabled. No live provider capture or new permissions. See [release preparation](docs/RELEASE_PREPARATION.md), [security review](docs/RELEASE_SECURITY_REVIEW.md) and [store listing draft](release/store/LISTING.md).


## Support and release

[Privacy Policy](PRIVACY_POLICY.md) · [Support](SUPPORT.md) · [Final launch gate](docs/FINAL_LAUNCH_GATE.md). Public support issues must not contain private conversation data.
