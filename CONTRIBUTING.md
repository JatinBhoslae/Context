# Contributing to ContextOS

Thank you for your interest in contributing to **ContextOS**.

## Development Setup

```bash
npm install
npm run dev
```

Load `.output/chrome-mv3` as an unpacked extension in `chrome://extensions` with Developer Mode enabled.

## Mandatory Standards

- **Local-First & Offline**: Do not introduce mandatory backend servers, cloud databases, external AI APIs, or telemetry.
- **Strict TypeScript & Zod**: Maintain `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and `noImplicitOverride`. Validate all external/storage/messaging boundaries with Zod schemas.
- **Minimal Permissions**: Do not add `<all_urls>` or unnecessary browser permissions.
- **Verification**: All changes must pass:
  ```bash
  npm run format:check
  npm run typecheck
  npm run lint
  npm test
  npm run build
  npm run test:e2e
  ```

