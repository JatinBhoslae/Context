# Chrome Web Store Release Checklist — ContextOS v0.1.0

## 1. Store Listing Description

**Title**: ContextOS — Local-First AI Conversation Continuity Engine  
**Short Summary**: Preserve and reconstruct conversational state, decisions, and preferences across AI platforms—100% locally.

**Description**:
ContextOS is a local-first conversational context reconstruction and transfer engine. Instead of dumping raw transcripts or relying on lossy summaries, ContextOS extracts structured Context DNA (confirmed decisions, rejected approaches, technical artifacts, active tasks, and communication preferences) and compiles a portable `CRP v1.0` rehydration prompt.

## 2. Permission Justification

- `storage`: Required to persist user preferences and transient explicit source handoffs; local conversation sessions use IndexedDB.
- `contextMenus`: Required for the explicit **Send selected text to ContextOS** action. Receives only browser-supplied user selection; no automatic DOM extraction.
- No host permissions, `activeTab`, `scripting`, cookies or network observation permissions are requested. Before publication, verify the generated manifest and disclose the new permission in the listing.

## 3. Privacy Disclosures

- **Single Purpose**: Reconstruct and transfer conversational context locally.
- **Data Usage**: Does not collect, transmit, or sell user data. All processing runs locally in the browser.

## 4. User Onboarding Instructions

1. Click the ContextOS toolbar icon to open the popup.
2. Paste a conversation transcript or import a supported export file (`ChatGPT conversations.json`, Markdown, or JSON).
3. Click **Generate Context** to compile a portable `CRP v1.0` prompt.
4. Click **Copy Context** and paste it into any destination AI conversation.

## 5. Screenshot Requirements (Manual Before Submission)

- 1280×800 or 640×400 screenshots showing:
  1. Compact Popup with generated `CRP v1.0` context.
  2. Workspace view with Session Teleportation and Context DNA inspection.
  3. Options page showing local-first privacy & token budget settings.

## 6. Release-candidate verification gate (Batch 4)

Do not mark a gate complete until the corresponding check has actually been run on the final source/build.

- [ ] `npm run typecheck` and `npm run lint` pass with no errors (record warnings).
- [ ] `npm test` passes; record count, commit and date.
- [ ] `npm run build` and `npm run test:e2e` pass (two installed-browser scenarios).
- [ ] `python3 scripts/check_release.py` passes; record total bytes, largest JS chunk and artifact fingerprint.
- [ ] Manually verify selected-text menu on a permitted local test page; review-first Workspace source, partial-capture notice, and consumed handoff cannot replay.
- [ ] Verify clipboard/export confirmation, safe reset/delete, backup restore cancellation, redacted reports and stale transfer fallback.
- [ ] Verify light/dark/system theme, keyboard navigation, focus visibility, zoom/reflow and labels with assistive technology; record defects.
- [ ] Test representative short and large supported sources; record latency and budget warnings. Do not infer latency from bundle size.
- [ ] Review current known issues, capture policy, privacy policy and permissions before publication. No automatic provider extraction or claims of guaranteed model continuity.
- [ ] Record benchmark evaluation separately. No empirical performance score without actual destination responses and scoring.
- [ ] `npm run zip`; inspect the release archive and verify the intended extension version/listing/screenshot requirements.

A passed static manifest check is not a security certification. A successful test suite does not establish every Phase 14 requirement as complete.

## Benchmark study gate

- [ ] Run full verification after applying the benchmark batch (expected 430 tests/36 files and 2 Chrome E2E cases).
- [ ] Prepare and report an empty study; verify `unevaluated` with no inferred scores.
- [ ] Collect/review real destination responses under recorded settings and report matched coverage.
- [ ] Verify manual selected-text capture, accessibility, runtime performance and provider authorization before release claims.

See `docs/BENCHMARK_STUDY.md`. Automated benchmark tooling does not constitute a store-release approval or empirical cross-model evaluation.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

## Final product validation gates

- [ ] Verify marked local HTML and rich clipboard preview/failure behavior.
- [ ] Verify exact Workspace copy, partial/unredacted cancellation and overflow blocking.
- [ ] Collect and review actual development continuation and repeated destination migration responses.
- [ ] Run staged profile and record actual stage measurements; assess bundle/startup separately.
- [ ] Confirm provider authorization before any automatic DOM capture; this release leaves it disabled.
- [ ] Remove generated benchmark backup directory from Git index (preserve local data).

See `PRODUCT_VALIDATION.md`.

## Current production-preparation gate

Use [RELEASE_PREPARATION.md](RELEASE_PREPARATION.md), [RELEASE_SECURITY_REVIEW.md](RELEASE_SECURITY_REVIEW.md) and [store listing draft](../release/store/LISTING.md) as the current scoped gate; earlier checklist summaries are historical. Do not claim automatic provider extraction. Verify final build and dependencies, run all tests, manually review native selection/UX and actual privacy behavior, package the build, take real screenshots and complete developer dashboard declarations.


## Final launch checklist

Use [FINAL_LAUNCH_GATE.md](FINAL_LAUNCH_GATE.md) as the active launch checklist; previous phase entries are historical. Record actual results, including accessibility, account verification, submission and approval.
