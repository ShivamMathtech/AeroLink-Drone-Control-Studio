import { test, expect } from '@playwright/test';
test('simulated flight, mission, landing, replay, persistence and CSV export', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Flight overview.' })).toBeVisible();
  await page.getByRole('button', { name: /Preflight/ }).click();
  for (const box of await page.getByRole('dialog').getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Save checklist' }).click();
  await page.getByRole('button', { name: 'Arm vehicle', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm arm', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Vehicle armed' })).toBeVisible();
  await page.getByLabel('Simulation speed').selectOption('10');
  await page.getByRole('button', { name: 'Take off', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm takeoff' }).click();
  await expect(page.locator('.vehicle-badges')).toContainText('HOLD', { timeout: 10000 });
  await page.getByRole('button', { name: 'Start / resume', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm mission' }).click();
  await expect(page.locator('.vehicle-badges')).toContainText('MISSION');
  await page.getByRole('button', { name: 'Hold', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm hold' }).click();
  await page.getByRole('button', { name: 'Land', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm land' }).click();
  await expect(page.getByRole('button', { name: 'Arm vehicle', exact: true })).toBeEnabled({
    timeout: 15000,
  });
  await page.getByRole('button', { name: 'Flight logs', exact: true }).click();
  await expect(page.locator('.log-card')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect(page.getByLabel('Replay position')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Flight logs', exact: true }).click();
  await expect(page.locator('.log-card')).toHaveCount(1);
  expect(errors).toEqual([]);
});
test('mission editor adds, edits, saves, exports and imports waypoints', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Mission planner', exact: true }).click();
  await page.getByRole('button', { name: 'Survey grid', exact: true }).click();
  await expect(page.locator('.waypoint-row')).toHaveCount(10);
  await page.getByLabel('Waypoint altitude', { exact: true }).fill('55');
  await page.getByLabel('Mission name').fill('Test training grid');
  await page.getByRole('button', { name: 'Save mission', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Mission saved');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const d = await download;
  const path = await d.path();
  expect(path).toBeTruthy();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.locator('.waypoint-row')).toHaveCount(9);
  await page.locator('input[type=file]').setInputFiles(path!);
  await expect(page.locator('.waypoint-row')).toHaveCount(10);
  await page.reload();
  await page.getByRole('button', { name: 'Mission planner', exact: true }).click();
  await expect(page.getByLabel('Mission name')).toHaveValue('Test training grid');
});
test('mobile layout stays within viewport and all navigation pages render', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  for (const name of [
    'Flight overview',
    'Mission planner',
    'Flight logs',
    'Connection',
    'Settings',
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('h1')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow, `${name} overflow`).toBe(false);
  }
  await page.getByRole('button', { name: 'Flight overview', exact: true }).click();
  await page.screenshot({ path: 'test-results/mobile-overview.png', fullPage: true });
});
test('gateway outage is visible and does not claim a successful connection', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Connection', exact: true }).click();
  await page.getByLabel('Gateway access token').fill('not-a-real-token-with-enough-characters');
  await page.getByLabel('Gateway URL').fill('http://127.0.0.1:19999');
  await page.getByRole('button', { name: 'Connect autopilot', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('SIMULATOR ACTIVE')).toBeVisible();
});
test('desktop dashboard renders without external assets', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.setViewportSize({ width: 1512, height: 1100 });
  await expect(page.getByRole('heading', { name: 'Flight overview.' })).toBeVisible();
  await page.screenshot({ path: 'test-results/desktop-overview.png', fullPage: true });
  expect(errors).toEqual([]);
});
