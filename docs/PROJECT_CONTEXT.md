# Project Context

## Vision

ContextOS is a universal AI conversation continuity engine that transfers an ongoing AI conversation across AI platforms while preserving full working state—original history, user preferences and knowledge level, interaction style, project requirements, explicit and implicit decisions, rejected approaches, mistakes and corrections, exact technical implementations/code, task status, temporal ordering, conversational references, and exact continuation point.

## Primary User Workflow

1. Open an existing AI conversation or import available conversation data.
2. Open the ContextOS extension popup.
3. Click **Generate Context**.
4. Copy the generated portable plain-text or Markdown prompt.
5. Paste into another AI conversation and continue working seamlessly (e.g., `"next"`, `"continue"`, `"use the previous approach"`).

## Planned Technology Stack

- **Extension Framework**: WXT (`Manifest V3`)
- **UI**: React.js + Tailwind CSS v4
- **Language & Validation**: TypeScript (strict) + Zod
- **HTML/Markdown & Search (upcoming phases)**: Turndown + Turndown GFM, MiniSearch
- **Local Persistence (upcoming phases)**: `chrome.storage.local` (settings) + IndexedDB via Dexie.js (conversation snapshots/ledgers)
- **Crypto & Tokenization (upcoming phases)**: Web Crypto API, `gpt-tokenizer` (or equivalent local tokenizer)
- **Testing & Quality**: Vitest, Testing Library, Playwright, ESLint, Prettier

## Development Phases Overview

- **Phase 1 (Complete)**: Project initialization, WXT + React + TS + Tailwind + ESLint/Prettier + Vitest + Playwright setup, minimal MV3 manifest (`storage` only), modular directory skeleton, typed message passing, functional popup and options pages, and baseline docs.
- **Upcoming Phases (Not Yet Implemented)**:
  - Conversation Intermediate Representation (CIR) & normalization pipeline (`Turndown` / GFM).
  - Platform adapters & importers (`adapters/`, `importers/`).
  - Core continuity engines (`capture`, `context-dna`, `behavior`, `negative-memory`, `decisions`, `session-state`, `references`, `delta`, `integrity`, `privacy`, `tokenization`, `storage`, `export`).
  - Context Compiler & Context Rehydration Protocol (`core/compiler/`, `core/protocol/`, `templates/`).
  - Conversation Continuity Benchmark & end-to-end continuity verification.


## Consolidated A–F corrective update

See [current corrective ledger](CONSOLIDATED_CORRECTIVE_RELEASE.md) for scope, implementation evidence, remaining gates and verification procedure. This update is prepared against `89bf910`; full dependency-backed verification is pending. Active-path projection, observed bounded local snapshots, experimental CRP 2.0, opt-in copied prompt registry, narrow error resolution and serialization expansion, and pilot/profile tooling are delivered. This supersedes earlier status summaries, not the original requirements. No real destination scores or release approval are claimed.
