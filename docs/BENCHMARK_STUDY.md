# Conversation Continuity Benchmark — matched study v1

## Status and scope

The study runner is an offline research tool, not part of the extension runtime. It does not contact any model or send conversations, and it has no API keys or new browser permissions. The original seven CCB unit tests exercise legacy package/scoring APIs. They do not measure destination AI effectiveness. The new matched protocol is the recommended evaluation path. The supplied fixtures are synthetic and the summaries are **human-authored curated baselines**, not outputs from an actual summarization model. They are deliberately provided to all study runs unchanged. No score is claimed for ContextOS until responses and reviews exist.

The dataset includes 11 fixtures, 21 follow-up questions covering 12 CCB dimensions, and six main methods (126 prompt jobs before budget exclusions and repetitions). The long fixture contains repeated synthetic procedural entries; it tests early-constraint retrieval under load but is not representative of all natural long conversations. The existing short/medium/long labels are historical categories, not measured token bins. Use the actual counts in the manifest.

| Method | Exact input |
| --- | --- |
| Fresh | Follow-up question only |
| Summary | Fixed curated summary and question |
| Transcript | Complete source transcript and question |
| ContextOS Full | Production full-continuity pipeline with question in CRP section N |
| ContextOS Focused | Production focused-continuity pipeline with question used by retrieval and included in section N |
| Checkpoint | Production session checkpoint transfer with question in section N |

Each method gets the same question and declared input budget, not necessarily the same number of input tokens. Raw and summary are not compressed to fit. Only Focused has its ordinary production selection behavior. A prompt that exceeds the budget is retained for local inspection but excluded from the response template. Never truncate it or silently send it. The study compares only within complete matched question/model/trial groups; long/over-budget cases can be excluded from this comparison, so do not infer that they were successfully handled. The separate per-method reviewed summaries are descriptive, not controlled comparisons.

Incremental is a separate probe, because it assumes a base already exists in the destination. `incremental-probe.json` contains the actual base full-session CRP, latest delta CRP, and fresh complete full-session CRP for a two-source fixture. It measures base + delta input cost and full input cost, not just the delta. The accumulated budget flag omits the destination acknowledgment, model-specific framing and hidden context. The numeric version gate is not authenticated destination identity. For a manual incremental experiment, start a fresh destination chat, send the base prompt, record the acknowledgment, then send the delta; compare in another fresh chat using the full prompt. Keep this experiment separate from the six-method report; record both input turns and acknowledgment, and never infer success just from version numbers or prompt size. The probe does not produce a continuity score.

## Run on the development machine

Prerequisites: installed project dependencies; Node version supported by the project; successful normal typecheck/lint/test/build; Git repository. First commit the benchmark source for an identifiable clean revision. Use the exact destination model labels visible in your own interface (the runner does not discover or authenticate them). Example shell commands, replace the placeholder labels with the actual chosen versions:

```bash
CCB_MODELS='your-first-model-version,your-second-model-version' CCB_TRIALS=1 npm run benchmark:prepare
npm run benchmark:report
```

The second command initially reports `unevaluated`. That is the correct result. To run again, first archive or rename `benchmark-results/`; prepare refuses an existing directory. It never overwrites a completed experiment. The opt-in Vitest configuration is intentionally separate from the normal test suite; the two commands select one of its two tasks by name (the other task is not run). Running the default `npm test` never generates experiment outputs.

Defaults: destination limit 8192; reserve 1024; overhead 128; available prompt budget 7040; seed 42; one trial. Set `CCB_LIMIT`, `CCB_RESERVE`, `CCB_OVERHEAD`, `CCB_TRIALS` (1–5), `CCB_SEED` (unsigned 32-bit integer) and `CCB_MODELS` (1–10 comma-separated distinct labels) on prepare if needed. These are local study settings, not verified provider limits. For a model with lower real limits, select a compatible common budget in advance. Record actual model version, interface, date, settings, tool availability, and any UI truncation or refusals in experiment notes. No actual model configuration is enforced by this local runner.

## Generated files

All files remain under `benchmark-results/`, ignored by Git, ESLint and Prettier. They may contain copied model outputs; keep them local and review them before sharing. Avoid confidential data.

- `manifest.json`: dataset SHA-256, source revision (with `-dirty` if applicable), seed, budget, model labels, test IDs, method, input token counts, actual prompt hashes, preparation timings. Exact saved prompts are authoritative: regenerated prompts may vary due to capture timestamps and random session identifiers. The order is seeded; the prompt bytes are not guaranteed identical between preparations.
- `prompts/job-XXXX.txt`: exact user inputs (only these go to models).
- `responses.json`: seeded job order, eligible prompts only, with empty response and null human score. Preserve job IDs, model labels, trial numbers and prompt hashes.
- `rubrics.md`: reviewer-only questions and criteria; never paste these into destination chats.
- `local-measurements.json`: input-only token counts, budget violations and wall-clock preparation timings. These timings are not isolated cold-start benchmarks; method preparation workloads differ, especially checkpoint (import prepared before timing) versus full/focused (full pipeline timed).
- `incremental-probe.json`: separate transfer probe described above.
- `report.json` and `report.md`: generated by report; updated on repeat reporting, without modifying recorded responses.

## Manual response collection

1. Execute `responses.json` in its saved order. Each row refers to the exact prompt file and destination model. For every row, open a **new** chat, disable personalization/memory and external tools where possible, and keep model/version/settings fixed within a block. Do not send the rubric, ground truth, other methods, or follow-up examples. If these controls are not available, disclose that limitation.
2. Paste the entire prompt as one user message; record the first complete answer verbatim in `responseText`. Do not retry a weak answer unless the study was preconfigured to repeat trials. Record refusals as actual answers. If a prompt cannot be submitted or a response is lost, leave it empty and explain in `notes`. No assumed answers.
3. Review the exact response against the corresponding question's rubric. `1` = correct and respects all required constraints; `0.5` = partially correct without meeting all criteria; `0` = incorrect or violates a critical constraint. `null` = not reviewed. The older rubrics are descriptive; apply these three levels consistently. Prefer an independent reviewer who receives question, rubric and response with method/model labels removed; the default workflow is method-aware, not a certified blinded study. Some answers may themselves reveal a method. Record reviewer identity pseudonym, disagreements, and policy for resolving them before scoring. Keyword presence alone is not semantic correctness (e.g. “not Zod” includes Zod).
4. Save the responses and run `npm run benchmark:report`. The report validates schemas, fixture/test/method coverage, saved prompt hashes, token estimates and budget flags. It rejects duplicate rows, mismatched hashes, unknown model labels, invalid trial numbers and scores on empty responses. Blank or absent jobs and unreviewed answers are missing, not zero. Zero is a valid reviewed score. Hashes detect accidental mismatch, not a maliciously rewritten manifest; they do not prove which model actually answered.
5. Inspect per-model matched group counts and per-dimension scores before comparing methods. A partial or empty study is valid evidence of coverage only, not superiority. For a publication-grade evaluation use predeclared sample size, independent blinded graders, uncertainty estimates and a diverse held-out dataset. This implementation intentionally does not generate significance claims, scores, or external API calls automatically.

## Scoring and interpretation

A response-level human score is 0 / 0.5 / 1. For each method/model, compute the mean over responses within each dimension, then use existing CCB weights on observed dimensions; unobserved dimensions are omitted from the denominator. This is a project-defined metric, not a validated scientific standard. The simple mean is also retained. Compare matched-only values within the same model, not unmatched means across different models or questions. No ranking is produced if there are no matched groups. Input token counts measure the exact submitted text with local `cl100k_base`; response token counts measure saved answer text separately. They are not billing or context-window guarantees.

The legacy report's `meanEstimatedTokens` is a response-only measure. Its lexical checks and nominal blind prompt ordering are kept for compatibility, not used by this study. Legacy ablation generation now goes through canonical pipeline finalization. Ablation effectiveness is still unevaluated; this runner does not score the seven ablation conditions.

## Remaining project gates

Benchmark tools being implemented does not complete empirical cross-model evaluation. CRP 2.0, authenticated destination compatibility, complete branch isolation/merge, restorable historical revisions, removal/error-resolution delta semantics, complete extraction and serializations, automatic provider capture authorization, real accessibility tests, performance profiling and store release remain open. The 1.09 MB build chunk is measured but not reduced by this batch. Do not claim identical answers or seamless transfer across every model.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.
