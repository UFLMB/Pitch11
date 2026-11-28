import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(path.resolve('/tmp/p11-browser/package.json'));
const { chromium } = require('playwright');
const baseURL = process.env.PITCH11_BASE_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
});

const results = [];
try {
  for (const profile of [
    { name: 'desktop', viewport: { width: 1440, height: 900 }, isMobile: false },
    { name: 'mobile-portrait', viewport: { width: 390, height: 844 }, isMobile: true }
  ]) {
    const context = await browser.newContext({
      viewport: profile.viewport,
      deviceScaleFactor: profile.isMobile ? 2 : 1,
      isMobile: profile.isMobile,
      hasTouch: profile.isMobile
    });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    const httpErrors = [];

    page.on('console', message => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', error => pageErrors.push(error.stack || error.message));
    page.on('response', response => {
      if (response.status() >= 400) httpErrors.push({ url: response.url(), status: response.status() });
    });
    page.on('requestfailed', request => {
      failedRequests.push({
        url: request.url(),
        error: request.failure()?.errorText || 'unknown'
      });
    });

    const response = await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    assert.ok(response && response.ok(), `${profile.name}: main page returned HTTP ${response?.status()}`);
    await page.waitForSelector('canvas', { state: 'visible', timeout: 15000 });
    await page.waitForTimeout(4500);

    const canvasState = await page.locator('canvas').first().evaluate(canvas => ({
      width: canvas.width,
      height: canvas.height,
      rect: (() => {
        const r = canvas.getBoundingClientRect();
        return { width: r.width, height: r.height };
      })()
    }));
    assert.ok(canvasState.width > 0 && canvasState.height > 0,
      `${profile.name}: game canvas has no drawing buffer`);
    assert.ok(canvasState.rect.width > 0 && canvasState.rect.height > 0,
      `${profile.name}: game canvas is not laid out`);
    assert.equal(pageErrors.length, 0,
      `${profile.name}: uncaught page errors:\n${pageErrors.join('\n')}`);

    const origin = new URL(baseURL).origin;
    const localFailures = failedRequests.filter(item => {
      try { return new URL(item.url).origin === origin; } catch { return false; }
    });
    assert.equal(localFailures.length, 0,
      `${profile.name}: same-origin requests failed:\n${JSON.stringify(localFailures, null, 2)}`);

    results.push({
      profile: profile.name,
      httpStatus: response.status(),
      canvas: canvasState,
      uncaughtPageErrors: pageErrors.length,
      consoleErrors,
      failedRequests,
      httpErrors
    });
    await context.close();
  }
} finally {
  await browser.close();
}

for (const result of results) {
  console.log(`[PASS] ${result.profile}: HTTP ${result.httpStatus}, canvas ${result.canvas.width}x${result.canvas.height}, no uncaught page errors or same-origin request failures.`);
  if (result.consoleErrors.length) {
    console.warn(`[DIAGNOSTIC] ${result.profile}: ${result.consoleErrors.length} console error(s):`);
    for (const error of result.consoleErrors) console.warn(`  - ${error}`);
  }
  if (result.httpErrors.length) {
    console.warn(`[DIAGNOSTIC] ${result.profile}: HTTP error responses:`);
    for (const error of result.httpErrors) console.warn(`  - HTTP ${error.status}: ${error.url}`);
  }
  if (result.failedRequests.length) {
    console.warn(`[DIAGNOSTIC] ${result.profile}: ${result.failedRequests.length} failed request(s):`);
    for (const failure of result.failedRequests) console.warn(`  - ${failure.url}: ${failure.error}`);
  }
}
