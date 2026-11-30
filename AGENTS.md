# AGENTS.md — ContextOS Engineering Guide

## Project Summary

**ContextOS** is a local-first Chrome Manifest V3 browser extension built with WXT, React, TypeScript (strict mode), Tailwind CSS, and Zod. Its purpose is to preserve and reconstruct conversational state across AI platforms without acting as an ordinary transcript dumper or lossy summarizer.

## Mandatory Operating Rules for Coding Agents

1. **Follow Sequential Phases**: Inspect the repository and `docs/DEVELOPMENT_STATUS.md` before writing code. Implement only the requested phase and stop cleanly at the phase boundary.
2. **Local-First & Offline**: Never introduce mandatory backend servers, cloud databases, external AI APIs, authentication, or telemetry containing user conversation content.
3. **Never Fabricate State**: Distinguish confirmed facts, inferred candidates, and unknown information. Never synthesize missing messages, decisions, or preferences.
4. **Minimal Permissions & Security**: Never add broad host permissions (`<all_urls>`), remote executable scripts, cookie/token collection, or hidden prompt/instruction extraction.
5. **Strict Typing & Runtime Validation**: Keep TypeScript strict mode (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`) and validate runtime boundaries (storage, messaging, imports) with Zod schemas.
6. **Honest Verification**: Only report tests, builds, type checks, and E2E runs as passing if executed after the final edit with zero skipped/relaxed assertions.
7. **Keep Documentation Updated**: Update `docs/DEVELOPMENT_STATUS.md`, `docs/DECISIONS.md`, and relevant architecture/protocol/security/testing docs whenever functionality or architecture changes.

## Local Development Commands

```bash
npm install          # Install dependencies and run wxt prepare
npm run dev          # Start WXT development server (Chrome MV3)
npm run build        # Build production Chrome MV3 bundle to .output/chrome-mv3
npm run zip          # Package production extension archive
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run lint         # ESLint flat config with strictTypeChecked
npm run format       # Format repository with Prettier
npm run format:check # Verify Prettier formatting
npm test             # Run Vitest unit and integration tests
npm run test:e2e     # Run Playwright Chrome MV3 E2E tests
```

## Key Architecture Entry Points

- `wxt.config.ts`: WXT + React + Tailwind v4 + MV3 manifest configuration.
- `entrypoints/background.ts`: Minimal MV3 service worker wiring `registerRuntimeMessageListener()`.
- `entrypoints/popup/`: Extension popup UI (`App.tsx`, `main.tsx`, `index.html`, `style.css`).
- `entrypoints/options/`: Extension options UI (`App.tsx`, `main.tsx`, `index.html`, `style.css`).
- `types/extension.ts` & `schemas/extension.ts`: Shared TypeScript interfaces and Zod runtime schemas.
- `utils/backgroundHandler.ts`, `utils/messaging.ts`, `utils/storage.ts`: Strict background routing, validated runtime messaging, and local settings persistence.
