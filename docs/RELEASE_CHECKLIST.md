# Chrome Web Store Release Checklist — ContextOS v0.1.0

## 1. Store Listing Description

**Title**: ContextOS — Local-First AI Conversation Continuity Engine  
**Short Summary**: Preserve and reconstruct conversational state, decisions, and preferences across AI platforms—100% locally.

**Description**:
ContextOS is a local-first conversational context reconstruction and transfer engine. Instead of dumping raw transcripts or relying on lossy summaries, ContextOS extracts structured Context DNA (confirmed decisions, rejected approaches, technical artifacts, active tasks, and communication preferences) and compiles a portable `CRP v1.0` rehydration prompt.

## 2. Permission Justification

- `storage`: Required to persist user preferences (`chrome.storage.local`) and local conversation sessions (IndexedDB) on the user's device. No host permissions (`<all_urls>`) are requested.

## 3. Privacy Disclosures

- **Single Purpose**: Reconstruct and transfer conversational context locally.
- **Data Usage**: Does not collect, transmit, or sell user data. All processing runs locally in the browser.

## 4. User Onboarding Instructions

1. Click the ContextOS toolbar icon to open the popup.
2. Paste a conversation transcript or import a supported export file (`ChatGPT conversations.json`, Markdown, or JSON).
3. Click **Generate Context** to compile a portable `CRP v1.0` prompt.
4. Click **Copy Context** and paste it into any destination AI conversation.

## 5. Screenshot Requirements (Manual Before Submission)

- 1280×800 or 640×400 screenshots showing:
  1. Compact Popup with generated `CRP v1.0` context.
  2. Workspace view with Session Teleportation and Context DNA inspection.
  3. Options page showing local-first privacy & token budget settings.

