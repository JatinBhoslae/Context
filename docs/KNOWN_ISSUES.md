# Known Issues (Phase 13 Audit)

1. **P0 — Session Transfer Stubs**: `exportSessionTransfer` in `core/session-state/sessionTeleportation.ts` returns counts/summaries instead of full compiled `CRP v1.0` prompts or structured deltas.
2. **P0 — DNA Overwrite on Re-import**: `importConversationIntoSession` replaces `session.currentContextDna` with the incoming conversation's DNA instead of merging.
3. **P0 — Unforwarded Token Budget**: _Fixed in Phase 14A_ (`runContextOSPipeline` now forwards `destinationLimitTokens` minus reserved output budget into `compileContextPrompt`).
4. **P0 — Redaction After Integrity Hash**: _Fixed in Phase 14A_ (`contentIntegrityHash` is now computed on `finalPrompt` after redaction).
5. **P1 — Unstable CIR IDs**: _Fixed in Phase 14A_ (`cirBuilder.ts` now derives deterministic SHA-256 IDs for messages, versions, blocks, attachments, and citations).
6. **P1 — Decision & Task State Heuristics**: `decisionLedger.ts` and `conversationStateEngine.ts` have false positives on questions, numbered explanations, and task completion targets.
7. **P1 — Non-Temporal Reference Resolution**: `referenceResolver.ts` resolves references against final state rather than state at the reference's message index.
8. **P1 — Disconnected UI Workflows**: Popup lacks file import; Workspace lacks full session version history and option wiring.
9. **P2 — Unevaluated Benchmark**: CCB framework is implemented and unit-tested, but has not been evaluated against live destination AI models.


## Milestone 8B–8G follow-up

Application source integration has been prepared but not executed against the complete dependency tree. True branch-scoped conflict resolution, historical reconstruction, destination-base identity, raw import metadata boundaries, CRP envelope correctness and performance/accessibility measurement remain open. Source handoffs have a logical expiry, not guaranteed immediate memory cleanup. The older Phase 13 observations above are historical and may not reflect all corrective work since that audit.

## Core correctness follow-up

The new batch is source-prepared with 16 regression cases, not yet fully verified. Explicitly associated text revisions depend on stable turn positions. Local legacy derived IDs may change when recomputed. History replay is bounded and uses current captured active revisions, not restorable historical snapshots. Branch previews are attribution-aware but do not apply or reconstruct full ancestry. Session-wide transfers still use CRP v1.0 and numeric base-version compatibility. Automatic verified prompt registration, record removals/error-resolution deltas, strict branch isolation, robust non-English extraction, reversible protocol boundaries and broader acceptance testing remain open.


## Batch 3 follow-up

Automatic third-party DOM capture remains disabled pending provider permission. Selected text can omit role labels, formatting, attachments and earlier turns. The ChatGPT projection excludes recognized internal nodes but cannot guarantee all sensitive content is absent; historical backups/sessions are not retrospectively cleaned. Session-memory handoffs now serialize claims in the background worker, but expired abandoned records may persist until later cleanup or browser restart. Security and accessibility certification, true historical snapshots, CRP 2.0, branch-local reconstruction, authenticated transfer identity, large-bundle optimization and actual native menu verification remain open.
