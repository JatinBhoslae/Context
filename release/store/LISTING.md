# ContextOS — Chrome Web Store listing draft

## Name
ContextOS

## Short description
Transfer AI conversation context, decisions and tasks with local, reviewable prompts.

## Category (proposed)
Productivity / Workflow & Planning, depending on categories offered by the current dashboard.

## Detailed description
Move your working context between AI chats without manually rebuilding every decision or task. ContextOS imports conversations you supply, reconstructs working state locally, and generates a portable prompt you can review and copy into another AI conversation.

- Import supported ChatGPT JSON exports, generic JSON, Markdown, text or explicitly role-marked HTML.
- On permitted pages, send manually selected text to ContextOS through the Chrome context menu.
- Review captured speaker roles, task progress, decisions, preferences and code references.
- Choose Full, Focused or Raw mode; configure a local token estimate and review omissions.
- Save and merge local conversation sessions, and manage local backups.
- Optionally redact detected secrets. Review every prompt before sharing.

ContextOS has no backend, analytics or external AI API integration. It does not automatically extract complete AI provider conversations. The destination model may interpret context differently, and files or omitted turns may not be available. Redaction and state extraction are heuristic. Use only content you are authorized to transfer. ContextOS is independent and not affiliated with AI providers.

## Single purpose
Reconstruct and transfer user-supplied AI conversation context locally, with explicit review and user-controlled sharing.

## Permission justification
- `storage`: local settings and temporary explicit Workspace handoffs. Conversation sessions are held in IndexedDB.
- `contextMenus`: receive the text the user explicitly selected on a permitted page and open the review Workspace. No browsing-history or host permissions.
- Incognito disabled. No remote hosted code, network observation, cookies permission or live provider adapter requested.

## Privacy dashboard notes — developer must verify and certify
The extension processes user-supplied website content and may receive personal communications, personal information, authentication data or other sensitive data if the user includes it in a transcript. Data is processed locally and user-directed exports can be shared with a destination separately. Do not claim that sensitive categories can never be handled simply because there is no server. Complete the actual dashboard data-use questions based on current policy definitions and the final behavior. No data sale, advertising use or unrelated profiling is implemented. No third-party sharing is performed automatically by the extension. Do not certify before verifying final build and policy.

Privacy policy URL: https://github.com/JatinBhoslae/Context/blob/main/PRIVACY_POLICY.md

Public support URL: https://github.com/JatinBhoslae/Context/issues

The repository was confirmed public with issues enabled on 2026-12-02; verify the updated policy and support page while signed out after pushing this batch. Supply and verify a real developer contact email in the dashboard; the issue tracker is for non-confidential reports only. Do not submit placeholder fields.

## Listing assets
- Existing `public/icon/128.png`: 128×128 icon (verify visual quality before upload).
- `release/store/promo-440x280.png`: proposed small promo tile, not a screenshot.
- Generate actual 1280×800 screenshots using `npm run test:e2e` (launchReview.spec.ts, output `release-results/store-screenshots/`), then visually review 1–5 final-build screenshots with synthetic data only: Workspace structured import; generated prompt and task/decision state; saved session transfer; Settings privacy/budget. Avoid personal chats, account IDs, tokens or private URLs. No mock UI as evidence of functionality.
- Optional 1400×560 marquee and video are not necessary for initial submission.

## Submission order
1. Sign into Chrome Web Store Developer Dashboard; register and enable required account security (2-Step Verification). Confirm current fee and rules in the dashboard.
2. Run the release gates and create the validated production ZIP (not the source or installer ZIP).
3. Upload the ZIP to a new item. Complete listing and privacy fields; use actual screenshots and promo image.
4. Consider limited visibility for initial review/testing where offered. Submit for review only when gates and declarations are complete. Do not claim approval until the dashboard confirms it.

Official reference links (reviewed December 2, 2026):
- https://developer.chrome.com/docs/webstore/prepare
- https://developer.chrome.com/docs/webstore/cws-dashboard-listing
- https://developer.chrome.com/docs/webstore/images
- https://developer.chrome.com/docs/webstore/program-policies
- https://developer.chrome.com/docs/webstore/program-policies/limited-use
- https://chrome.google.com/webstore/devconsole
