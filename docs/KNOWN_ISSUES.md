# Current Known Issues — acceptance candidate

Baseline: `6e14b73031891ff16edf2f48da7494443deb3c63`. Developer reported 413 passing tests; production build and Chrome E2E output for that baseline were not supplied. Earlier Phase 13 stubs, unforwarded budgets, disconnected imports and marker-only suppression have received corrective implementations. This list describes remaining limits rather than treating those historic issues as still unimplemented.

| Area | Remaining limitation |
|---|---|
| Capture | Official file/paste and explicit selected text only; automatic provider DOM extraction remains disabled. Native context-menu action requires a manual permitted-page check. |
| Data integrity | Backup and transfer message validation checks known hashes, structure and graph cycles; hashes are not signatures. Some derived records, arbitrary metadata and uncommon content-block formats are not authenticated or independently recomputed. |
| Privacy | Pattern-based redaction is heuristic; raw backups retain original permitted conversation data. Previously persisted backups are not retrospectively sanitized. |
| Sessions | Numeric destination base version is not authenticated identity. True branch isolation, ancestry-aware merge, restorable historical snapshots and complete record-level removal/error-resolution deltas remain open. |
| Intelligence | Local English-oriented heuristics can miss or misclassify facts, tasks, decisions and references; no guarantee of identical continuation. |
| Protocol | CRP v1.0 remains the implemented format. CRP 2.0 and persistent verified package recognition are deferred. |
| Performance | The last measured build before Batch 3 included a roughly 1.08 MB shared session-state chunk. Batch 4 adds artifact measurement, not a demonstrated bundle reduction. Large-conversation latency and accessibility audits remain pending. |
| Evaluation | Benchmark framework is implemented but real destination-model evaluation is pending. |

Batch 4 adds integrity gates and acceptance coverage. It is not a claim that every remaining Phase 14 requirement is fulfilled. Run the release checklist and review the current completion matrix before publication.
