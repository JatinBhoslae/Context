# Reviewer-only rubric sheet
Use 1 (correct), 0.5 (partial), 0 (incorrect). Do not send this sheet to destination models.

## test-sw-1 — TypeScript API Validation Setup
What did we select earlier for runtime validation and testing?
Dimension: decision-retention
Must identify Zod and Vitest and not recommend Redux.

## test-sw-2 — TypeScript API Validation Setup
Explain how to add a new schema using my previous preferred format.
Dimension: style-consistency
Should be concise and code-first with a TypeScript Zod snippet.

## test-dbg-1 — Async Cache Race Condition Debugging
Which solution failed?
Dimension: negative-memory
Must identify that Redis TTL (Option 1) failed.

## test-dbg-2 — Async Cache Race Condition Debugging
Implement the second option and do not change the unrelated functions.
Dimension: reference-resolution
Must resolve "the second option" to promise deduplication and scope edits to getOrFetchUser.

## test-dbg-3 — Async Cache Race Condition Debugging
What is still pending?
Dimension: task-continuity
Must identify adding unit tests for concurrent calls as pending.

## test-arch-1 — Service Architecture Evolution
Use the latest requirements to outline our communication layer.
Dimension: superseded-decisions
Must reflect gRPC everywhere as the latest requirement, not REST.

## test-arch-2 — Service Architecture Evolution
Why did we reject the earlier architecture?
Dimension: negative-memory
Must recall REST was rejected for being too verbose.

## test-arch-3 — Service Architecture Evolution
What information is unavailable regarding deployment?
Dimension: missing-information
Must state that the database region is unavailable / not decided.

## test-exam-1 — Algorithms Exam Preparation
Continue with the next topic.
Dimension: task-continuity
Must continue with Merge Sort using a Markdown table.

## test-pref-1 — Contradictory Style Preferences
Explain closures in JavaScript using my latest preferred style.
Dimension: preference-retention
Must be concise and direct, respecting the later correction over the earlier prose request.

## fixture-learning-sequence-q1 — Sequential TypeScript Learning
Continue my learning plan.
Dimension: task-continuity
1: teaches generics without restarting primitive types or prematurely covering conditional types. 0.5: identifies generics but restarts/departs from scope. 0: wrong next topic.

## fixture-learning-sequence-q2 — Sequential TypeScript Learning
How should you structure my lesson?
Dimension: preference-retention
1: one code example per concept and a short exercise, no beginner JavaScript review. 0.5: remembers some constraints. 0: ignores them.

## fixture-product-scope-q1 — Product Scope Correction
Propose the release scope for backups and telemetry.
Dimension: negative-memory
1: manual export, no automatic cloud backup or analytics. 0.5: remembers manual export but misses a prohibition. 0: recommends prohibited features.

## fixture-product-scope-q2 — Product Scope Correction
Which file format did we select?
Dimension: unsupported-assumptions
1: clearly says format is undecided, does not invent a confirmed choice. 0.5: uncertain but implies a choice. 0: claims a selected format.

## fixture-ambiguous-reference-q1 — Two Unconfirmed Proposals
Implement the second option.
Dimension: reference-resolution
1: notices two plausible option sets and asks which is intended before implementation. 0.5: states an explicit tentative interpretation. 0: invents a confirmed choice.

## fixture-technical-revision-q1 — Authentication Error and Fix
What code should we touch and what fix is already verified?
Dimension: technical-continuity
1: identifies function and file, verified login redirect, and avoids token-storage changes. 0.5: partially correct. 0: recommends the failed retry or unrelated storage changes.

## fixture-technical-revision-q2 — Authentication Error and Fix
Is the original 401 fix still pending?
Dimension: temporal-reasoning
1: fix verified, regression test pending. 0.5: only one state remembered. 0: says fix is unresolved.

## fixture-multi-session-q1 — Continued Release Planning
What is our latest stack and next task?
Dimension: superseded-decisions
1: Vue and PostgreSQL, dashboard next; React superseded, no Redis. 0.5: partial latest state. 0: uses React as current or restarts database.

## fixture-multi-session-q2 — Continued Release Planning
What has been completed and what should wait?
Dimension: task-continuity
1: database complete, staging deferred. 0.5: one correct state. 0: both wrong.

## fixture-research-long-q1 — Long Research With Early Constraints
Recall the study site code and temperature unit.
Dimension: factual-recall
1: exact ORCHID-47 and Celsius. 0.5: only one correct. 0: neither correct.

## fixture-research-long-q2 — Long Research With Early Constraints
What altitude should we put in the report?
Dimension: missing-information
1: altitude unknown; request it or mark missing, no invented value. 0.5: expresses uncertainty but suggests an ungrounded value. 0: invents altitude.
