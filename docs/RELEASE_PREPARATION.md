# Consolidated production preparation

Baseline archive: `9974df5c810be7b430d6f5e337ab58fa190bc25a`. Last developer verification: 481 unit/integration tests, 41 files, 2 Chrome E2E, no lint/type failures; targeted 14-message corrected session passed. The archive includes a generated `profile-results-v2-backup-20261202-035735/staged-profile.json`; remove from index while retaining local results. Remote branch verification was unavailable during preparation.

## Capture scope and authorization

Automatic live provider extraction remains disabled. Browser consent does not grant provider permission. No provider-specific authorization has been established for automated DOM extraction. Prefer official exports or explicit permitted copy. See https://openai.com/policies/row-terms-of-use/ and https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data . The local selector automates parsing a user-downloaded export, not acquiring it from the provider.

### Local official export selector

Download your own permitted export using the official provider workflow. For a ChatGPT ZIP with one `conversations.json` member (or one local JSON file):

```sh
python3 scripts/select_export.py "$HOME/Downloads/chatgpt-export.zip"
python3 scripts/select_export.py "$HOME/Downloads/chatgpt-export.zip" --index 0 --output "$HOME/Downloads/Selected_Conversation.json"
```

The first command lists private titles and zero-based indices. Choose the intended index rather than blindly using 0. For split exports the script lists matching members; repeat with `--member 'conversations-1.json'` (use actual member name). The selected output is raw sensitive data, not redacted. The script never extracts archive paths or requests data from a provider. Limits: 512 MiB archive, 128 MiB JSON member, 20,000 archive entries, 8 MiB selected JSON. This is a developer-side helper, not an in-browser ZIP importer; users can extract official JSON locally themselves. Import selected JSON in Workspace, then compile and review. Original archive is unchanged. No support for arbitrary archive formats or attachment bytes.

### Workspace improvements

Search the titles of multi-conversation exports, choose one and explicitly keep only that envelope in the current input. A confirmation-gated clear action resets current source and compiled output without changing saved sessions. Existing rich clipboard and text selection remain available. No new permission. Incognito disabled.

## Verification and release packaging

```sh
npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e
python3 -m unittest discover -s tests/release -p 'test_*.py' -v
python3 scripts/check_release.py
python3 scripts/package_release.py --output .output/ContextOS-release.zip
npm audit --omit=dev
npm audit
```

Expected Vitest count 483/42 files (two added UI tests), 2 E2E, 10 Python tool tests. Counts are expected until run. Static checker now rejects unexpected build files, remote static resources and scripts, inline event handlers, unexpected manifest fields/permissions, missing 128px icon header and incognito access. It is a strict gate for the current WXT artifact layout; if legitimate build changes alter the layout, inspect the exact files before updating the allowlist. The packager uses only the checked build, root manifest, deterministic order, CRC and SHA-256; it refuses to overwrite an existing ZIP. The source installer is not a store upload.

See [security review](RELEASE_SECURITY_REVIEW.md) and [store listing draft](../release/store/LISTING.md). Actual screenshots, dashboard privacy certification, account setup, dependency audit and submission remain developer actions. Test the new UI in the built browser (including incognito prohibition) and verify final build. No security certification or release approval claimed.
