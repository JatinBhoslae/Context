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

## Batch 5 study limitations

No empirical continuity advantage has been established. Synthetic and curated-summary benchmarks can favor specific methods; the long fixture is intentionally repetitive. Budget exclusions and missing answers can reduce matched sample size. Human scoring is not independently verified; model identities/settings are manually recorded. Exact prompt hashes are mismatch detection, not authentication. Local generation times are not runtime/latency benchmarks. Incremental evaluation assumes a base in the destination and is measured separately, with acknowledgment costs excluded from local probe. The large chunk and the previously documented core, capture and accessibility limitations remain open.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.

## Product validation follow-up

One academic Focused transfer worked at 7,033 estimated tokens. Structured capture remains limited to supported exports and user-supplied marked fragments; clipboard formats may lose role markers, and unavailable attachments and original completeness cannot be inferred. Actual development and repeated external migrations are pending. Candidate deduplication and staged profiling are implemented but dependency-backed performance/UX verification is pending. See `PRODUCT_VALIDATION.md`.

### Context intelligence correction follow-up

The post-migration correction adds narrow explicit-task and technology rules, not general semantic inference. Complex or ambiguous task hierarchies, arbitrary technology aliases, code languages beyond the tested patterns, and real credential detection remain subject to manual review. Existing historical session snapshots are not rewritten. Run dependency-backed regressions and repeat the saved-session transfer before release.

### Current release-preparation status

Developer reported 481 passing tests and corrected saved-session validation. Prior targeted real ML and two-hop development fixture continuations succeeded; broad cross-model benchmarks remain unevaluated. Local export selection is supported; no approved automatic provider DOM capture. Core privacy/intelligence remain heuristic, bundle size warning remains, and full final browser/accessibility/dependency/store gates remain open. See `RELEASE_PREPARATION.md`.
