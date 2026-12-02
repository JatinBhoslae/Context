import { expect, test, chromium } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EXTENSION_PATH = path.resolve(process.cwd(), '.output/chrome-mv3');

test.describe('ContextOS Chrome MV3 extension', () => {
  test.beforeAll(() => {
    if (!fs.existsSync(path.join(EXTENSION_PATH, 'manifest.json'))) {
      throw new Error(
        `Built extension not found at ${EXTENSION_PATH}. Run "npm run build" before running E2E tests.`,
      );
    }
  });

  test('loads unpacked extension and renders popup and options pages', async () => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'contextos-pw-'));

    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });

    try {
      let [serviceWorker] = context.serviceWorkers();
      if (!serviceWorker) {
        serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
      }

      const manifest: unknown = JSON.parse(fs.readFileSync(path.join(EXTENSION_PATH, 'manifest.json'), 'utf8'));
      expect(manifest).toHaveProperty('permissions', ['storage', 'contextMenus']);
      expect(manifest).toHaveProperty('incognito', 'not_allowed');
      expect(manifest).not.toHaveProperty('host_permissions');
      expect(manifest).not.toHaveProperty('content_scripts');

      const extensionUrl = new URL(serviceWorker.url());
      const extensionId = extensionUrl.host;
      expect(extensionId).toBeTruthy();

      const popupPage = await context.newPage();
      await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
      await expect(popupPage.getByRole('heading', { name: 'ContextOS' })).toBeVisible();
      await expect(popupPage.getByText('Local', { exact: true })).toBeVisible();
      await expect(popupPage.getByRole('button', { name: 'Copy Context' })).toBeDisabled();
      await expect(popupPage.getByRole('button', { name: 'Generate Context' })).toBeEnabled();

      await popupPage
        .getByPlaceholder(/Paste conversation transcript/i)
        .fill('User: Hello\nAssistant: Preserved response in Chrome MV3.');
      await popupPage.getByRole('button', { name: 'Generate Context' }).click();
      const captureRegion = popupPage.getByRole('region', { name: 'Capture Result' });
      await expect(captureRegion).toBeVisible();
      await expect(captureRegion.getByText('2 messages')).toBeVisible();
      await expect(popupPage.getByRole('button', { name: 'Copy Context' })).toBeEnabled();

      const optionsPage = await context.newPage();
      await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
      await expect(optionsPage.getByRole('heading', { name: 'ContextOS Settings' })).toBeVisible();

      const plainTextRadio = optionsPage.getByRole('radio', { name: /Plain Text/i });
      await plainTextRadio.click();
      await expect(optionsPage.getByText('Settings saved locally.')).toBeVisible();

      await optionsPage.reload();
      await expect(optionsPage.getByRole('radio', { name: /Plain Text/i })).toBeChecked();

      await popupPage.reload();
      await expect(popupPage.getByLabel('Output format')).toHaveValue('plain-text');
      await popupPage.getByLabel('Import File', { exact: true }).setInputFiles({
        name: 'conversations.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify([
          { title: 'First', messages: [{ role: 'user', content: 'PRIVATE_UNSELECTED' }] },
          { title: 'Second', messages: [{ role: 'user', content: 'Selected file conversation' }] },
        ])),
      });
      await expect(popupPage.getByLabel('Select conversation')).toBeVisible();
      await popupPage.getByLabel('Select conversation').selectOption('1');
      await popupPage.getByRole('button', { name: 'Generate Context' }).click();
      await expect(popupPage.getByRole('region', { name: 'Capture Result' })).toContainText('Title: Second');
      const handoffText = 'User: Handoff source in Chrome.\nAssistant: Ready for review.';
      await popupPage.getByPlaceholder(/Paste conversation transcript/i).fill(handoffText);
      popupPage.once('dialog', (dialog) => { void dialog.accept(); });
      const handoffPagePromise = context.waitForEvent('page');
      await popupPage.getByRole('button', { name: 'Send source to Workspace' }).click();
      const handoffPage = await handoffPagePromise;
      await expect(handoffPage.getByLabel('Source Transcript / JSON')).toHaveValue(handoffText);
      await expect(handoffPage.getByRole('button', { name: 'Compile Context' })).toBeEnabled();
      await handoffPage.reload();
      await expect(handoffPage.getByLabel('Source Transcript / JSON')).toHaveValue('');
      await handoffPage.close();

      const workspace = await context.newPage();
      await workspace.goto(`chrome-extension://${extensionId}/workspace.html`);
      await expect(workspace.getByRole('button', { name: 'Compile Context' })).toBeEnabled();
      await workspace.getByLabel('Source Transcript / JSON').fill('User: We will use React.\nAssistant: React is selected.');
      await workspace.getByRole('button', { name: 'Compile Context' }).click();
      await expect(workspace.getByRole('button', { name: 'Export Raw .json' })).toBeVisible();
      await workspace.getByRole('button', { name: 'Manage saved sessions' }).click();
      await workspace.getByLabel('Session title').fill('E2E local session');
      await workspace.getByRole('button', { name: 'Create session', exact: true }).click();
      await expect(workspace.getByText('Session created.', { exact: true })).toBeVisible();
      workspace.once('dialog', (dialog) => { void dialog.accept(); });
      await workspace.getByRole('button', { name: 'Add compiled conversation' }).click();
      await expect(workspace.getByText('Conversation imported.', { exact: true })).toBeVisible();
      await workspace.getByRole('button', { name: 'Generate session transfer' }).click();
      await expect(workspace.getByRole('button', { name: 'Copy session context' })).toBeEnabled();
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('protects raw exports and restores a local session across browser pages', async () => {
    test.setTimeout(60_000);
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'contextos-acceptance-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium', headless: true, acceptDownloads: true,
      args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
      const extensionId = new URL(worker.url()).host;
      const workspace = await context.newPage();
      await workspace.goto(`chrome-extension://${extensionId}/workspace.html`);
      const compile = workspace.getByRole('button', { name: 'Compile Context' });
      await expect(compile).toBeEnabled();
      const password = 'acceptance-demo-password';
      await workspace.getByLabel('Source Transcript / JSON').fill(`User: We will use React.\nUser: DB_PASSWORD="${password}"\nAssistant: Keep credentials private.`);
      await workspace.getByLabel('Optional Next User Request').fill('Continue authentication.');
      await compile.click();
      const rawButton = workspace.getByRole('button', { name: 'Export Raw .json' });
      await expect(rawButton).toBeVisible();
      await expect(workspace.locator('pre').first()).toContainText('Continue authentication.');
      await expect(workspace.locator('pre').first()).not.toContainText(password);

      // Cancellation must not create raw-export metadata.
      workspace.once('dialog', (dialog) => { void dialog.dismiss(); });
      await rawButton.click();
      await expect(workspace.getByRole('region', { name: 'raw JSON export metadata' })).toHaveCount(0);
      const redactedDownloadPromise = workspace.waitForEvent('download');
      await workspace.getByRole('button', { name: 'Export Redacted .json' }).click();
      const redacted = await redactedDownloadPromise;
      const redactedText = fs.readFileSync(await redacted.path(), 'utf8');
      expect(redactedText).not.toContain(password);
      expect(redactedText).toContain('Keep credentials private.');
      await expect(workspace.getByRole('region', { name: 'redacted JSON export metadata' })).toBeVisible();
      workspace.once('dialog', (dialog) => { void dialog.accept(); });
      const rawDownloadPromise = workspace.waitForEvent('download');
      await rawButton.click();
      const raw = await rawDownloadPromise;
      expect(fs.readFileSync(await raw.path(), 'utf8')).toContain(password);
      await expect(workspace.getByRole('region', { name: 'raw JSON export metadata' })).toBeVisible();

      await workspace.getByRole('button', { name: 'Manage saved sessions' }).click();
      const title = workspace.getByLabel('Session title');
      await title.fill('Backup acceptance');
      await workspace.getByRole('button', { name: 'Create session', exact: true }).click();
      await expect(workspace.getByText('Session created.', { exact: true })).toBeVisible();
      workspace.once('dialog', (dialog) => { void dialog.accept(); });
      await workspace.getByRole('button', { name: 'Add compiled conversation' }).click();
      await expect(workspace.getByText('Conversation imported.', { exact: true })).toBeVisible();
      workspace.once('dialog', (dialog) => { void dialog.accept(); });
      const backupPromise = workspace.waitForEvent('download');
      await workspace.getByRole('button', { name: 'Export raw backup' }).click();
      const backup = await backupPromise;
      const backupBytes = fs.readFileSync(await backup.path());
      expect(backupBytes.toString('utf8')).toContain(password);
      await expect(workspace.getByText('Raw backup download initiated.', { exact: true })).toBeVisible();

      await workspace.reload();
      await workspace.getByRole('button', { name: 'Manage saved sessions' }).click();
      const saved = workspace.getByLabel('Saved session');
      await saved.selectOption({ label: 'Backup acceptance (v2)' });
      await workspace.getByLabel('Session title').fill('Renamed acceptance');
      await workspace.getByRole('button', { name: 'Rename selected' }).click();
      await expect(workspace.getByText('Session renamed.', { exact: true })).toBeVisible();
      const restore = workspace.getByLabel('Restore raw backup', { exact: true });
      const backupFile = { name: 'session.json', mimeType: 'application/json', buffer: backupBytes };
      workspace.once('dialog', (dialog) => { void dialog.dismiss(); });
      await restore.setInputFiles(backupFile);
      await expect(workspace.getByText('Operation cancelled.', { exact: true })).toBeVisible();
      await expect(saved.locator('option:checked')).toHaveText('Renamed acceptance (v3)');
      // The default overwrite preference requires both confirmations.
      workspace.once('dialog', (dialog) => {
        workspace.once('dialog', (confirmation) => { void confirmation.accept(); });
        void dialog.accept();
      });
      await restore.setInputFiles(backupFile);
      await expect(workspace.getByText('Backup restored.', { exact: true })).toBeVisible();
      await expect(saved.locator('option:checked')).toHaveText('Backup acceptance (v2)');
      await workspace.getByLabel('Transfer type').selectOption('incremental-delta');
      await workspace.getByLabel('Known destination version').fill('99');
      await workspace.getByRole('button', { name: 'Generate session transfer' }).click();
      await expect(workspace.getByText('Use a full-session transfer instead.', { exact: true })).toBeVisible();
      await expect(workspace.getByRole('button', { name: 'Copy session context' })).toHaveCount(0);
      await workspace.getByLabel('Known destination version').fill('1');
      await workspace.getByRole('button', { name: 'Generate session transfer' }).click();
      await expect(workspace.getByRole('button', { name: 'Copy session context' })).toBeEnabled();
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});
