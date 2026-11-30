import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Native capture/updater integration is exercised on Windows; these tests cover
// the actual React UI, WebGL startup and portable project workflow in Chromium.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('auralith.tutorial.done', '1'));
  // Keep checks independent of the public effect-pack server.
  await page.route('https://raw.githubusercontent.com/**', route => route.abort());
  await page.goto('/');
});

test('navigation stays in sync with buttons and Home shortcuts', async ({ page }) => {
  for (const label of ['Home', 'Editor', 'Overlay', 'Audio', 'Output', 'Server', 'Devices', 'Settings']) {
    await page.getByRole('navigation').getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('.app')).toHaveAttribute('data-page', label.toLowerCase());
    await expect(page.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page.locator('[aria-current="page"]')).toHaveAttribute('aria-label', label);
    await expect(page.locator('.side')).toBeVisible();
  }
  await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Open Editor', exact: true }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-page', 'editor');
  await expect(page.locator('.effect-pack-manager')).not.toHaveAttribute('open');
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  await page.getByRole('button', { name: 'Back to Edit', exact: true }).click();
  await expect(page.locator('.statusstrip')).toContainText('Edit');
});

test('Clean Capture fills the window even when entered from Home', async ({ page }) => {
  await page.getByRole('button', { name: 'Clean Capture', exact: true }).first().click();
  await expect(page.locator('.canvas-wrap')).toBeVisible();
  await expect(page.getByRole('navigation')).toBeHidden();
  const canvas = await page.locator('.canvas-wrap').boundingBox();
  expect(canvas?.width).toBe(1440);
  expect(canvas?.height).toBe(900);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-page', 'home');
});

test('backdrop, shape, effects, undo/redo and portable save/open remain functional', async ({ page }) => {
  // CI renders the full-resolution scene in software while exercising a complete
  // save/open round trip; retain all assertions but allow that slower renderer.
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('button', { name: 'Open Editor', exact: true }).click();
  await page.locator('#file').setInputFiles('src/assets/wolf-header-main.webp');
  await page.getByRole('button', { name: 'Shape', exact: true }).click();
  await page.locator('.canvas-wrap').click({ position: { x: 300, y: 220 } });
  await expect(page.getByRole('heading', { name: 'SHAPE GEOMETRY' })).toHaveCount(1);
  await expect(page.locator('.statusstrip')).toContainText('1 effects');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'SHAPE GEOMETRY' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'SHAPE GEOMETRY' })).toHaveCount(1);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const download = await downloadPromise;
  const savedPath = await download.path();
  expect(savedPath).toBeTruthy();
  const project = JSON.parse(await readFile(savedPath!, 'utf8'));
  expect(project.regions).toHaveLength(1);
  expect(project.regions[0].shape).toBe('rect');
  expect(project.regions[0].effects[0].kind).toBe('GlowBloom');
  expect(project.backdropDataUrl).toMatch(/^data:image\//);
  await page.getByRole('button', { name: 'Delete Region', exact: true }).click();
  await page.locator('#proj').setInputFiles(savedPath!);
  await page.locator('.canvas-wrap').click({ position: { x: 300, y: 220 } });
  await expect(page.getByRole('heading', { name: 'SHAPE GEOMETRY' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('compact editor keeps the canvas and controls reachable', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole('button', { name: 'Open Editor', exact: true }).click();
  const canvas = await page.locator('.canvas-wrap').boundingBox();
  expect(canvas!.width).toBeGreaterThan(500);
  expect(canvas!.height).toBeGreaterThan(400);
  await expect(page.getByRole('button', { name: 'Clean Capture', exact: true }).first()).toBeInViewport();
  await expect(page.locator('.effect-pack-manager > summary')).toBeInViewport();
});
