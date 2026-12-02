import { chromium, expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = path.resolve('.output/chrome-mv3');
const evidencePath = path.resolve('release-results/store-screenshots');

async function checkReflow(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test('launch review: keyboard focus, narrow reflow, themes and synthetic screenshots', async () => {
  test.setTimeout(90_000);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'contextos-launch-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const origin = `chrome-extension://${new URL(worker.url()).host}`;
    const workspace = await context.newPage();
    await workspace.goto(`${origin}/workspace.html`);
    await expect(workspace.getByRole('main')).toBeVisible();
    const compile = workspace.getByRole('button', { name: 'Compile Context' });
    await expect(compile).toBeEnabled();
    await workspace.keyboard.press('Tab');
    await expect(workspace.locator(':focus')).toBeVisible();
    await expect(workspace.locator(':focus')).toHaveCSS('outline-style', 'solid');
    const synthetic = 'User: We will use Vue and PostgreSQL.\nAssistant: Confirmed.\nUser: Here is our plan:\n1. Setup database\n2. Build authentication\n3. Deploy to production\n\nUser: I completed step 1. Skip deployment for now.';
    await workspace.getByLabel('Source Transcript / JSON').fill(synthetic);
    await compile.click();
    await expect(workspace.getByRole('button', { name: 'Copy compiled context' })).toBeEnabled();
    const preview = workspace.getByRole('region', { name: 'Context inspection preview' });
    await expect(preview).toHaveAttribute('tabindex', '0');
    await expect(preview).toContainText('Vue');
    await checkReflow(workspace, 320);
    await checkReflow(workspace, 1280);
    fs.mkdirSync(evidencePath, { recursive: true });
    await workspace.evaluate(() => { window.scrollTo(0, 0); });
    await workspace.screenshot({ path: path.join(evidencePath, '01-workspace.png'), animations: 'disabled' });

    await workspace.getByRole('button', { name: 'Manage saved sessions' }).click();
    await workspace.getByLabel('Session title').fill('Demo project continuity');
    await workspace.getByRole('button', { name: 'Create session', exact: true }).click();
    await expect(workspace.getByText('Session created.', { exact: true })).toBeVisible();
    workspace.once('dialog', (dialog) => { void dialog.accept(); });
    await workspace.getByRole('button', { name: 'Add compiled conversation' }).click();
    await expect(workspace.getByText('Conversation imported.', { exact: true })).toBeVisible();
    await workspace.getByRole('button', { name: 'Generate session transfer' }).click();
    await expect(workspace.getByRole('button', { name: 'Copy session context' })).toBeEnabled();
    const transfer = workspace.getByRole('region', { name: 'Session transfer preview' });
    await expect(transfer).toHaveAttribute('tabindex', '0');
    await transfer.scrollIntoViewIfNeeded();
    await workspace.screenshot({ path: path.join(evidencePath, '02-session-transfer.png'), animations: 'disabled' });

    const options = await context.newPage();
    await options.goto(`${origin}/options.html`);
    const theme = options.getByLabel('Theme preference');
    await expect(theme).toBeEnabled();
    await theme.selectOption('light');
    await expect(options.getByRole('main')).toHaveAttribute('data-context-theme', 'light');
    await checkReflow(options, 320);
    await checkReflow(options, 1280);
    await options.evaluate(() => { window.scrollTo(0, 0); });
    await options.screenshot({ path: path.join(evidencePath, '03-settings.png'), animations: 'disabled' });
    await theme.selectOption('system');
    await expect(options.getByRole('main')).toHaveAttribute('data-context-theme', 'system');
    await options.emulateMedia({ colorScheme: 'light' });
    await expect(options.getByRole('main')).toHaveCSS('color-scheme', 'light');
    await options.emulateMedia({ colorScheme: 'dark' });
    await expect(options.getByRole('main')).toHaveCSS('color-scheme', 'dark');
    const popup = await context.newPage();
    await popup.goto(`${origin}/popup.html`);
    await expect(popup.getByRole('button', { name: 'Generate Context' })).toBeEnabled();
    await checkReflow(popup, 400);
    await checkReflow(popup, 320);
  } finally {
    await context.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
