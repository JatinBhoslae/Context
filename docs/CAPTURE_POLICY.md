# Capture policy — user-selected text and official exports

ContextOS transfers data that the user supplies and has permission to use. This release adds a browser-native context-menu command for manually selected text, not automatic extraction from a conversation page. Use official provider export or copy facilities wherever selection is not permitted. The extension does not determine whether a user's particular use is authorized; a browser permission is not provider permission.

## Current capture capabilities

| Source | Available input | Automatic provider DOM extraction |
| --- | --- | --- |
| ChatGPT | Official conversations.json, manually supplied transcript | Disabled |
| Claude | User-supplied export converted to supported JSON/Markdown or copied text; native export adapter not claimed | Disabled |
| Gemini | Official response export/copy followed by supported input import; native adapter not claimed | Disabled |
| Perplexity / DeepSeek / other | User-supplied supported JSON/Markdown/text; native adapter not claimed | Disabled |
| Permitted HTTP(S) page | Explicit browser selection via context menu, for review in Workspace | Not performed |

Check the current terms and official product help before adding any provider-specific adapter. In particular, OpenAI's terms restrict automatic/programmatic extraction, and Anthropic's consumer terms restrict scraping/automated access absent explicit permission. Links checked during Batch 3 preparation (2026-12-01):

- OpenAI terms: https://openai.com/policies/terms-of-use/
- ChatGPT data exports: https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data
- Anthropic consumer terms: https://www.anthropic.com/legal/consumer-terms
- Claude export help: https://support.claude.com/en/articles/9450526-export-your-claude-data
- Gemini export help: https://support.google.com/gemini/answer/14184041?co=GENIE.Platform%3DDesktop
- Chrome contextMenus API: https://developer.chrome.com/docs/extensions/reference/api/contextMenus

No claim of provider approval or universal terms compliance is made. Automatic DOM extraction must remain disabled unless authorization for the specific platform and workflow is established, with separately reviewed minimal permissions, real fixture tests, no authentication/hidden-state collection, bounded user-triggered capture, completeness reporting and manual verification.

## User-selected workflow

1. On a page you are permitted to copy from, select the visible conversation text manually.
2. Right-click and choose **Send selected text to ContextOS**. This explicitly passes the selection to temporary extension session storage, not to a remote service.
3. Workspace opens with the text. Review missing turns and speaker labels; copy may lose formatting or attachments. Correct labels if necessary. The selected-text capture method cannot verify completeness or provider identity.
4. Choose compilation settings and compile, review the portable prompt, then copy or export it explicitly.

The context-menu workflow declines incognito, editable-field and non-top-level frame selections. No raw text enters the URL. The 1 MiB handoff cap and five-minute logical expiry are local limits. Use a permitted official export or direct paste for larger input (up to the existing 8 MiB input cap). A valid selection is not automatically saved as a session; saving a session and external sharing require additional actions.

## Official ChatGPT export retention

Recognized hidden/internal export nodes are omitted from the normalized messages and retained source projection. Arbitrary provider message metadata is dropped; recognized attachment/citation/model information remains. `rawSource` for this importer is no longer the original export bytes, and a visible-source projection is not an official export backup. The original local file is not modified. Unrecognized data, user-provided secrets, and prior sessions/backups may still contain sensitive material. Raw and redacted exports remain distinct, with mandatory raw-export confirmations and heuristic redaction disclaimers.

## Explicit rich clipboard and marked local HTML

User-supplied HTML fragments with explicit `data-contextos-role` or `data-message-author-role` values of `user`/`assistant` may be converted locally. Parsing uses detached inert template content; the extension does not attach the markup, fetch referenced resources, inspect provider pages or execute scripts. Unmarked, nested, conflicting or unsupported roles/surrounding text fail closed. Recognized hidden/internal/control elements and media/link targets are omitted; provider CSS visibility, completeness and original attachment content are not verified. Preview clipboard turns before applying; inspect converted JSON for file imports. This is not a provider DOM adapter or approval.

### Production local-export workflow

The developer-side `scripts/select_export.py` supports an explicitly supplied local JSON or ZIP containing conversation JSON. It lists titles and writes one chosen raw envelope to a new private JSON file; no network or disk extraction of archive paths. See `RELEASE_PREPARATION.md` for limits. Workspace can search titles and isolate a selected envelope immediately. Incognito is disabled. No new provider authorization or live DOM adapter.
