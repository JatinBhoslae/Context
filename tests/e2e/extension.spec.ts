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
});
