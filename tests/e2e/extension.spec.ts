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

      const extensionUrl = new URL(serviceWorker.url());
      const extensionId = extensionUrl.host;
      expect(extensionId).toBeTruthy();

      const popupPage = await context.newPage();
      await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
      await expect(popupPage.getByRole('heading', { name: 'ContextOS' })).toBeVisible();
      await expect(popupPage.getByText('Local', { exact: true })).toBeVisible();
      await expect(popupPage.getByRole('button', { name: 'Copy Context' })).toBeDisabled();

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
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});
