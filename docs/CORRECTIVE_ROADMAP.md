# Corrective Engineering Roadmap

This roadmap sequences fixes by dependency order for subsequent corrective phases.

## Phase 14A — Core Identity, Privacy, and Budget Plumbing (P0)

1. **Deterministic CIR IDs** (`core/normalization/cirBuilder.ts`): Derive stable IDs from `sourceId` / `contentHash` + message index while preserving legitimate repeated messages.
2. **Pre-Hash Redaction & Budget Forwarding** (`core/compiler/pipelineOrchestrator.ts`): Apply secret redaction before `compileContextPrompt` and forward `destinationLimitTokens` into `budget.maxEstimatedTokens`.

## Phase 14B — State, Decision, and Reference Accuracy (P1)

3. **Decision Ledger** (`core/context-dna/decisionLedger.ts`): Separate questions, proposals, confirmations, and scoped instructions; represent ambiguity explicitly.
4. **Conversation State** (`core/session-state/conversationStateEngine.ts`): Match task completions to referenced tasks; exclude non-task numbered explanation lists.
5. **Time-Aware Reference Resolver** (`core/references/referenceResolver.ts`): Resolve references using state snapshots up to the referencing message index.

## Phase 14C — Session Teleportation & Delta Engine (P0)

6. **Real Transfer Payloads** (`core/session-state/sessionTeleportation.ts`): Compile full `CRP v1.0` prompts for full-session, delta, and checkpoint transfers.
7. **Incremental DNA & Message Updates** (`core/delta/deltaEngine.ts`): Apply updated message versions and merge accumulated Context DNA.

## Phase 14D — Compiler Completeness & UI Integration (P1–P2)

8. **Compiler Enhancements** (`core/compiler/contextCompiler.ts`): Remove arbitrary 2×120 char style cap and serialize full attachment/citation/branch metadata.
9. **Popup & Workspace Wiring** (`entrypoints/popup/App.tsx`, `entrypoints/workspace/App.tsx`): Expose file import, stored options, and session version history.
