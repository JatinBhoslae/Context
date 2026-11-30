# Testing Strategy & Verification

## Test Layers

| Layer               | Runner                               | Location             | Scope                                                                                                                                                                     |
| ------------------- | ------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit Tests          | Vitest (`happy-dom`)                 | `tests/unit/`        | Zod schemas, local storage, Turndown HTML-to-Markdown normalization, all 4 importers & edge-case fixtures, React popup/capture/options UI                                 |
| Integration Tests   | Vitest (`WxtVitest` + `fakeBrowser`) | `tests/integration/` | Typed runtime messaging (`sendRuntimeMessage` → `registerRuntimeMessageListener` → `handleRuntimeMessage`) and Capture Engine schema/registry pipeline                    |
| E2E Extension Tests | Playwright (`chromium`)              | `tests/e2e/`         | Loads production MV3 build from `.output/chrome-mv3`, resolves service worker & extension ID, verifies `popup.html`, interactive capture, `options.html`, and persistence |

## Running Tests Locally

```bash
npm test          # Run all Vitest unit + integration tests
npm run test:e2e  # Run Playwright E2E extension tests (requires prior `npm run build`)
npm run typecheck # Run TypeScript strict type checking
npm run lint      # Run ESLint strictTypeChecked checks
```

## Playwright Notes

- Playwright tests load the built unpacked extension at `.output/chrome-mv3` using `chromium.launchPersistentContext` with `--disable-extensions-except` and `--load-extension`.
- Always run `npm run build` before `npm run test:e2e`.
- Install Playwright's Chromium binary once per machine if missing: `npx playwright install chromium`.
