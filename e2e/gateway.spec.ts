import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';
const TOKEN = 'browser-protocol-test-token-123456789';
test('MAVLink UI connects, uploads, commands and attaches after reload', async ({ page }) => {
  test.skip(
    process.env.AEROLINK_GATEWAY_E2E !== '1',
    'Run with AEROLINK_GATEWAY_E2E=1 after installing Python gateway test dependencies.',
  );
  const python =
    process.env.E2E_PYTHON ??
    path.resolve(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  const server = spawn(python, ['-m', 'backend.tests.e2e_server'], {
    cwd: process.cwd(),
    stdio: 'pipe',
  });
  let output = '';
  server.stderr.on('data', (d) => (output += d));
  server.stdout.on('data', (d) => (output += d));
  try {
    await expect
      .poll(
        async () => {
          try {
            return (await fetch('http://127.0.0.1:8766/api/health')).status;
          } catch {
            return 0;
          }
        },
        { timeout: 12000, message: output },
      )
      .toBe(200);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    const connect = async () => {
      await page.getByRole('button', { name: 'Connection', exact: true }).click();
      await page.getByLabel('Gateway URL').fill('http://127.0.0.1:8766');
      await page.getByLabel('Gateway access token').fill(TOKEN);
      await page.getByLabel('MAVLink endpoint').fill('udpin:127.0.0.1:14680');
      await page.getByRole('checkbox', { name: /Enable flight commands/ }).check();
      await page.getByRole('button', { name: 'Connect autopilot', exact: true }).click();
      await expect(page.getByText('MAVLINK CONNECTED', { exact: true })).toBeVisible();
    };
    await connect();
    await page.getByRole('button', { name: 'Mission planner', exact: true }).click();
    await page.getByRole('button', { name: 'Upload to autopilot' }).click();
    await page.getByRole('dialog').getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Confirm upload' }).click();
    await expect(page.getByRole('status')).toContainText('Mission accepted');
    await page.getByRole('button', { name: 'Flight overview', exact: true }).click();
    await page.getByRole('button', { name: /Preflight/ }).click();
    for (const box of await page.getByRole('dialog').getByRole('checkbox').all()) await box.check();
    await page.getByRole('button', { name: 'Save checklist' }).click();
    const command = async (label: string, confirm: string) => {
      await page.getByRole('button', { name: label, exact: true }).click();
      await page.getByRole('dialog').getByRole('checkbox').check();
      await page.getByRole('button', { name: confirm, exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    };
    await command('Arm vehicle', 'Confirm arm');
    await expect(page.getByRole('button', { name: 'Vehicle armed' })).toBeVisible();
    await command('Take off', 'Confirm takeoff');
    await expect(page.locator('.metric-number').first()).toHaveText('30.0m');
    await command('Start / resume', 'Confirm mission');
    await expect(page.locator('.vehicle-badges')).toContainText('AUTO');
    await command('Hold', 'Confirm hold');
    await expect(page.locator('.vehicle-badges')).toContainText('LOITER');
    await command('Land', 'Confirm land');
    await expect(page.getByRole('button', { name: 'Arm vehicle', exact: true })).toBeEnabled();
    await page.reload();
    await connect();
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await page.getByRole('dialog').getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Confirm disconnect' }).click();
    await expect(page.getByText('MAVLINK DISCONNECTED', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Use simulator', exact: true }).click();
    await expect(page.getByText('SIMULATOR ACTIVE', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    server.kill('SIGTERM');
    await new Promise<void>((resolve) => {
      if (server.exitCode !== null) return resolve();
      server.once('exit', () => resolve());
      setTimeout(() => {
        server.kill('SIGKILL');
        resolve();
      }, 3000);
    });
  }
});
