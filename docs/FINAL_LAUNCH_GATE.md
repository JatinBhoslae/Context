# ContextOS 0.1.0 — final launch gate

Baseline `498f3b46ba317e7d3d65fdbd1be77b2c4fa85b51`, remote commit and archive metadata matched. Prior user-reported results: 483 Vitest, 2 installed-browser tests, 10 Python tests, zero reported npm audit vulnerabilities, static package check passed. Those results do not certify the new build.

## Local verification (new build)

Run `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e`. Expected 483 Vitest and 3 browser tests; launch review adds one browser test. Run `python3 -m unittest discover -s tests/release -p 'test_*.py' -v`, `python3 scripts/check_release.py`, `npm audit --omit=dev`, `npm audit`. Create a fresh production archive with `python3 scripts/package_release.py --output .output/ContextOS-release.zip` (remove/move any prior archive if packaging refuses overwrite). Record revision, test counts, package SHA-256. Generated screenshots are under ignored `release-results/store-screenshots/`. Do not commit private transcripts or generated reports.

## Manual accessibility / functional review — not yet executed

Use a fresh Chrome profile with synthetic fixture `validation/fixtures/development.html`, load `.output/chrome-mv3` unpacked. Never photograph actual conversations or account data.

| Check | How | Result |
|---|---|---|
| Keyboard only | Tab and Shift+Tab through popup, workspace, options; Enter/Space activate buttons; inspect focus visibility and order | Pending |
| Preview scrolling | Focus named preview with Tab, scroll with arrows/PageDown; inspect long code and session transfers | Pending |
| Reflow | 320px wide and 200% zoom, confirm controls and dialogs usable without page-level horizontal scrolling | Pending |
| Themes | Dark/light/system, inspect text/background contrast, errors and disabled states | Pending |
| Screen reader | macOS VoiceOver: landmarks, labels, button states, status/error announcements, scroll region names | Pending |
| Capture | Open local synthetic HTML fixture, manually select visible text on an authorized local HTTP page; context menu opens review, no automatic session save | Pending |
| Selection | Import a multi-conversation demo JSON; search title, isolate selection, cancel then confirm clear | Pending |
| Transfer | Compile, review redaction/omissions, copy; check large budget warning blocks copy | Pending |
| Session | Create, merge, transfer, cancel reset/delete, redacted report, raw backup restore; verify expected data | Pending |
| Screenshots | Review generated 1280x800 PNGs for readability, completeness, no private info | Pending |

Automated focus/reflow checks are not a WCAG conformance audit. Record actual outcomes and defects, and fix release-blocking issues before submission.

## Store submission — developer action

1. Push this batch after local verification. Verify [privacy policy](https://github.com/JatinBhoslae/Context/blob/main/PRIVACY_POLICY.md) and [support page](https://github.com/JatinBhoslae/Context/blob/main/SUPPORT.md) signed out. GitHub Issues is public; do not solicit private data. Provide a real verified support/contact email in the dashboard.
2. Open https://chrome.google.com/webstore/devconsole. Complete registration and any payment/account verification required by the dashboard. Use the verified **production** ZIP, never the source archive or installer.
3. Complete the listing using `release/store/LISTING.md`. Upload `public/icon/128.png`, `release/store/promo-440x280.png`, and visually approved actual screenshots from the launch review. Choose the appropriate productivity category and an initial visibility level (unlisted recommended for pilot, if offered). Do not claim automatic provider extraction or guaranteed continuity.
4. Complete the privacy fields accurately for locally processed website content and any sensitive categories that imported transcripts may contain. Verify actual data-use declarations and permission reasons. Review [current privacy guidance](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) and [program policies](https://developer.chrome.com/docs/webstore/program-policies). Enter the public HTTPS policy URL. Only the developer can attest to the disclosures.
5. Submit for review after gates pass. Record the item ID and dashboard submission status, not credentials. Do not advertise as approved until the actual dashboard shows approval and publication. A review may require revisions; no approval or date can be promised.
6. After approval, verify the store link and installation using a fresh profile, run a small synthetic transfer, confirm support and privacy URLs, then announce the actual release. For a revised package increment version as required; retain the package checksum and release commit. If a defect exposes private information, stop distribution and follow the dashboard remediation procedure.

## Provider authorization — separate from release

No new host permissions or live provider extraction. OpenAI's terms restrict programmatic extraction (https://openai.com/policies/row-terms-of-use/); authorization for provider-specific DOM capture is not established. Browser permission and user consent alone are not provider permission. Review each provider's current terms, get explicit scope for supported workflow, then review minimal permissions, user initiation, bounded visible data, role attribution, completeness notices, fail-closed behavior and fixture/live verification. Do not collect cookies, hidden state, credentials, private APIs or bypass controls. Official export and explicit user-supplied import remain the release workflow. See `release/store/PROVIDER_AUTHORIZATION.md` for a request template. No provider approval is claimed.
