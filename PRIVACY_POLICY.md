# Privacy Policy — ContextOS

**Effective Date**: 2026-11-30  
**Version**: 0.1.0

## Overview

ContextOS is a **local-first** Chrome Manifest V3 browser extension. It is designed to preserve and reconstruct conversational state on your local device without sending your conversations to external servers.

## Data Collection & Processing

- **No Remote Servers**: ContextOS does not operate any backend servers, cloud databases, or external AI APIs.
- **No Telemetry or Analytics**: ContextOS does not collect usage analytics, crash reports, or behavioral telemetry.
- **No Credential Collection**: ContextOS does not collect cookies, authentication tokens, or passwords.
- **Local Storage Only**: Imported conversations, Context DNA, compiled prompts, and settings are stored locally in your browser via `chrome.storage.local` and IndexedDB (Dexie.js).
- **Optional Secret Redaction**: ContextOS includes a local privacy engine that can redact detected API keys, tokens, and credentials before prompt compilation.

## Data Deletion

You can delete all locally stored sessions and settings at any time from the ContextOS Workspace or Options page, or by uninstalling the extension.

