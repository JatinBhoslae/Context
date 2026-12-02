# Privacy Policy — ContextOS

**Effective Date**: 2026-12-02  
**Version**: 0.1.0

## Overview

ContextOS is a **local-first** Chrome Manifest V3 browser extension. It is designed to preserve and reconstruct conversational state on your local device without sending your conversations to external servers.

## Data Collection & Processing

- **No Remote Servers**: ContextOS does not operate any backend servers, cloud databases, or external AI APIs.
- **No Telemetry or Analytics**: ContextOS does not collect usage analytics, crash reports, or behavioral telemetry.
- **No Credential Harvesting**: ContextOS does not access cookies, login/session tokens, password fields or hidden platform state. User-supplied conversation data can itself contain credentials; local filtering is heuristic.
- **Local Storage Only**: Settings are stored in `chrome.storage.local`; saved logical sessions in IndexedDB (Dexie.js); transient source and generated prompts may be held in the extension UI or browser-session memory.
- **Explicit Text Selection**: The `contextMenus` permission allows the browser to pass the text you manually select when you choose **Send selected text to ContextOS**. The extension does not read the page DOM or store the source URL or page title for this workflow. Workspace opens for review; compilation and transfer require subsequent user actions. Raw handoff data is limited to 1 MiB and is removed on redemption, cleanup of expired records, or browser restart. Logical expiration is five minutes; physical cleanup is not guaranteed at that instant.
- **Optional Secret Redaction**: ContextOS includes a local privacy engine that can redact detected API keys, tokens, and credentials during local prompt preparation and finalization. Detection is heuristic; review the output.

## Data Deletion

You can delete saved sessions using Workspace or reset settings using Options. Browser-session handoffs are cleared on browser restart. Uninstalling removes extension-local data; downloaded backups remain wherever you saved them.


### Observed revision snapshots and copied-prompt registry

Local saved sessions can retain up to twelve prior observed session versions within an aggregate eight MiB snapshot budget. These snapshots may contain prior unredacted conversation text and are included in raw backups. They are removed when the session is reset or deleted; retained copies of exported backups remain under your control. An explicitly copied request-free full session prompt may be remembered as its SHA-256 hash, scoped to that local session/branch and capped at 100 entries. The registry contains hashes and metadata, not the copied prompt, is excluded from backups, and is cleared on reset, deletion or restore. Omission on import is optional and exact-match only. Experimental CRP 2.0 transfer and profiling are local; manual model testing requires your explicit sharing.

Explicit rich clipboard/file import processes supplied HTML fragments locally, without attaching them to a page or contacting remote resources. Known hidden/internal/control elements and media/link targets are omitted; the converted transcript may still contain private data. User review and privacy filtering are required before transfer. No new browser permissions or remote services.

## User control and limited use

ContextOS uses user-supplied data only to provide its disclosed conversation-continuity features. ContextOS's use of user data adheres to the Chrome Web Store User Data Policy, including Limited Use restrictions. It does not sell conversation data, use it for advertising, or send it to developer-operated servers. It does not automatically transfer conversation data to AI services; you decide whether and where to paste or upload a generated prompt. The receiving service has its own privacy practices. Review that service's terms and your authority to share the content.

When importing an account export, choose only the conversation needed. The **Keep only selected conversation** control removes other envelopes from the active input; **Clear imported source** clears the active source and generated preview after confirmation. These actions do not delete saved sessions, original exports, downloaded copies, or reliably erase process memory. Incognito mode is disabled in the release manifest. Local storage is not independently encrypted by ContextOS. Protect your browser profile and review raw backups. A separately supplied developer-side local ZIP selector creates a new private JSON file only on explicit request and does not modify or upload the original archive. Delete intermediate files when no longer needed.


## Support and privacy questions

See [ContextOS support](https://github.com/JatinBhoslae/Context/blob/main/SUPPORT.md) for non-confidential support and local deletion guidance. GitHub issues are public; do not submit conversations, credentials, backups or private information there. Use the developer's verified contact listed in the Chrome Web Store for confidential inquiries after publication.
