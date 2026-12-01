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

> Live DOM extraction for third-party AI web apps is disabled (`supportsLiveDomExtraction: false`) to respect platform policies and minimal permissions (`["storage"]` only).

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
7. **Send source to Workspace** is an explicit raw-source handoff via temporary Chrome session storage (1 MiB, five-minute logical expiry; unconsumed records may remain until browser restart). No source content is placed in the URL.

**Verification note:** Milestone 8B–8G integration batch requires fresh local typecheck, lint, unit/integration and installed-browser E2E verification. Live DOM capture remains disabled. Branch-scoped historical reconstruction and the broader corrective roadmap remain incomplete.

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
