# Privacy Policy — ContextOS

**Effective Date**: 2026-12-01  
**Version**: 0.1.0

## Overview

ContextOS is a **local-first** Chrome Manifest V3 browser extension. It is designed to preserve and reconstruct conversational state on your local device without sending your conversations to external servers.

## Data Collection & Processing

- **No Remote Servers**: ContextOS does not operate any backend servers, cloud databases, or external AI APIs.
- **No Telemetry or Analytics**: ContextOS does not collect usage analytics, crash reports, or behavioral telemetry.
- **No Credential Harvesting**: ContextOS does not access cookies, login/session tokens, password fields or hidden platform state. User-supplied conversation data can itself contain credentials; local filtering is heuristic.
- **Local Storage Only**: Settings are stored in `chrome.storage.local`; saved logical sessions in IndexedDB (Dexie.js); transient source and generated prompts may be held in the extension UI or browser-session memory.
- **Explicit Text Selection**: The `contextMenus` permission allows the browser to pass the text you manually select when you choose **Send selected text to ContextOS**. The extension does not read the page DOM or store the source URL or page title for this workflow. Workspace opens for review; compilation and transfer require subsequent user actions. Raw handoff data is limited to 1 MiB and is removed on redemption, cleanup of expired records, or browser restart. Logical expiration is five minutes; physical cleanup is not guaranteed at that instant.
- **Optional Secret Redaction**: ContextOS includes a local privacy engine that can redact detected API keys, tokens, and credentials before prompt compilation.

## Data Deletion

You can delete saved sessions using Workspace or reset settings using Options. Browser-session handoffs are cleared on browser restart. Uninstalling removes extension-local data; downloaded backups remain wherever you saved them.
