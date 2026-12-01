# Requirements Traceability Matrix

Status categories:

- **Fully implemented and verified**
- **Implemented but unverified**
- **Partially implemented**
- **Implemented but disconnected**
- **Incorrect implementation**
- **Not implemented**

| Requirement                   | Phase | Implemented File                                             | Relevant Function                                        | Implementation Status          | Integration Status                            | Test Status        | Known Limitations                                         | Required Corrective Action                      |
| ----------------------------- | ----- | ------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------ | --------------------------------------------- | ------------------ | --------------------------------------------------------- | ----------------------------------------------- |
| File & Paste Capture          | 2     | `core/capture/captureEngine.ts`                              | `captureConversation`                                    | Fully implemented and verified | Partially connected (Popup lacks file picker) | Unit + Integration | Live DOM extraction disabled                              | Wire file importer into Popup UI                |
| CIR Normalization & Hashing   | 3     | `core/normalization/cirBuilder.ts`                           | `convertCapturedConversationToCIR`                       | Partially implemented          | Connected                                     | Unit               | Uses `randomUUID()` for IDs                               | Derive deterministic IDs from content/source    |
| Context DNA Extraction        | 4     | `core/context-dna/decisionLedger.ts`                         | `buildDecisionLedger`                                    | Partially implemented          | Connected                                     | Unit               | Broad regexes; weak subject extraction                    | Distinguish questions/proposals/confirmations   |
| Behavioral & Negative Memory  | 5     | `core/behavior/behaviorEngine.ts`                            | `analyzeBehaviorAndNegativeMemory`                       | Partially implemented          | Connected                                     | Unit               | Heuristic pattern matching                                | Refine conflict & scope handling                |
| Conversation State & Timeline | 6     | `core/session-state/conversationStateEngine.ts`              | `buildConversationState`                                 | Incorrect implementation       | Connected                                     | Unit               | Completion picks first task; numbered lists misclassified | Match referenced task; filter explanation lists |
| Reference Resolution          | 6     | `core/references/referenceResolver.ts`                       | `resolveConversationalReferences`                        | Incorrect implementation       | Connected                                     | Unit               | Uses final state instead of message-time state            | Implement time-aware candidate generation       |
| Context Compiler (CRP v1.0)   | 7     | `core/compiler/contextCompiler.ts`                           | `compileContextPrompt`                                   | Partially implemented          | Connected                                     | Unit               | 2×120 char style cap; incomplete metadata                 | Expand style examples & metadata serialization  |
| Session Teleportation & Delta | 8     | `core/session-state/sessionTeleportation.ts`                 | `importConversationIntoSession`, `exportSessionTransfer` | Incorrect implementation       | Implemented but disconnected                  | Unit               | Overwrites DNA; stubbed transfer payloads                 | Merge accumulated DNA; emit real CRP payloads   |
| Token & Privacy Pipeline      | 9     | `core/compiler/pipelineOrchestrator.ts`                      | `runContextOSPipeline`                                   | Incorrect implementation       | Connected                                     | Unit               | Budget not passed; redaction after hash                   | Pass budget; redact before hashing              |
| Extension UI/UX               | 10    | `entrypoints/popup/App.tsx`, `entrypoints/workspace/App.tsx` | `App`                                                    | Partially implemented          | Partially connected                           | Unit + E2E         | Missing file import & session history UI                  | Wire options, file import, and session history  |
| CCB Benchmark                 | 11    | `benchmark/*.ts`                                             | `generateEvaluationPackages`, `generateAblationPackages` | Implemented but unverified     | Standalone                                    | Unit               | Ablation/budget fixed in Phase 13; unevaluated            | Run manual cross-model evaluation               |

## Milestone 10 update

Matched study implementation: `benchmark/studyRunner.ts`, `studyReport.ts`, `studySchemas.ts`, `studyFiles.ts`, `study.benchmark.ts`; tests: `tests/unit/studyBenchmark.test.ts`; procedure: `docs/BENCHMARK_STUDY.md`. Source implementation prepared; real cross-model evaluation and full verification pending.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.
