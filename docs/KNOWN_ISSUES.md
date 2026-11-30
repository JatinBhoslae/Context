# Known Issues (Phase 13 Audit)

1. **P0 — Session Transfer Stubs**: `exportSessionTransfer` in `core/session-state/sessionTeleportation.ts` returns counts/summaries instead of full compiled `CRP v1.0` prompts or structured deltas.
2. **P0 — DNA Overwrite on Re-import**: `importConversationIntoSession` replaces `session.currentContextDna` with the incoming conversation's DNA instead of merging.
3. **P0 — Unforwarded Token Budget**: `runContextOSPipeline` in `core/compiler/pipelineOrchestrator.ts` does not pass `destinationLimitTokens` into `compileContextPrompt`.
4. **P0 — Redaction After Integrity Hash**: `redactSensitiveText` runs after `compileContextPrompt`, causing `contentIntegrityHash` to reflect unredacted text.
5. **P1 — Unstable CIR IDs**: `cirBuilder.ts` uses `crypto.randomUUID()`, breaking idempotent identity across re-imports.
6. **P1 — Decision & Task State Heuristics**: `decisionLedger.ts` and `conversationStateEngine.ts` have false positives on questions, numbered explanations, and task completion targets.
7. **P1 — Non-Temporal Reference Resolution**: `referenceResolver.ts` resolves references against final state rather than state at the reference's message index.
8. **P1 — Disconnected UI Workflows**: Popup lacks file import; Workspace lacks full session version history and option wiring.
9. **P2 — Unevaluated Benchmark**: CCB framework is implemented and unit-tested, but has not been evaluated against live destination AI models.

