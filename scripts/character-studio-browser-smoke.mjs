import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("/tmp/p11-browser/node_modules/playwright");
const baseUrl = process.env.PITCH11_BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(new URL("character-studio.html", baseUrl).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const status = document.querySelector("#status")?.textContent || "";
    const report = document.querySelector("#report")?.textContent || "";
    return status.startsWith("GENERATED") && /Skeleton bones/.test(report);
  }, undefined, { timeout: 60000 });

  const report = await page.locator("#report").innerText();
  assert.match(report, /Skeleton bones\s*\d+/);
  assert.match(report, /Generated segments\s*[1-9]\d*/);
  assert.match(report, /Vertices\s*[1-9]\d*/);
  assert.equal(await page.locator("#export").isEnabled(), true);

  await page.locator("#idleTest").click();
  await page.waitForFunction(() => (document.querySelector("#status")?.textContent || "").startsWith("ANIMATION TEST ·"), undefined, { timeout: 30000 });
  await page.locator("#stopTest").click();

  const setRange = (selector, value) => page.locator(selector).evaluate((element, nextValue) => {\n    element.value = String(nextValue);\n    element.dispatchEvent(new Event("input", { bubbles: true }));\n  }, value);\n  await setRange("#timeline", 0);
  await page.locator("#capturePose").click();
  await setRange("#timeline", 1);
  await setRange("#rotX", 25);
  await page.locator("#capturePose").click();
  await page.locator("#playCustom").click();
  await page.waitForFunction(() => (document.querySelector("#status")?.textContent || "").startsWith("CUSTOM ANIMATION ·"), undefined, { timeout: 10000 });

  const downloadPromise = page.waitForEvent("download", { timeout: 30000 });
  await page.locator("#exportAnimation").click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  assert.ok(downloadPath, "Animated GLB download should be materialized by Chromium.");
  assert.match(download.suggestedFilename(), /\.glb$/i);

  assert.deepEqual(pageErrors, [], "Character Studio must not emit uncaught browser errors.");
  console.log("Character Studio browser smoke test passed: FBX rig load, generated skinned mesh, Mixamo idle preview, custom pose authoring, animation playback, and GLB download.");
} finally {
  await browser.close();
}
