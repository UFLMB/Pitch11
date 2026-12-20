import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("/tmp/p11-browser/node_modules/playwright");
const baseUrl = process.env.PITCH11_BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });

try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const pageErrors = [], consoleErrors = [], failedRequests = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("requestfailed", request => {
    if (!/favicon\\.ico$/i.test(request.url())) failedRequests.push(request.url() + " :: " + (request.failure()?.errorText || "request failed"));
  });
  await page.goto(new URL("match-player-renderer-smoke.html", baseUrl).href, { waitUntil: "domcontentloaded" });
  try {
    await page.waitForFunction(() => ["pass", "fail"].includes(document.body.dataset.result), undefined, { timeout: 90000, polling: 100 });
  } catch (error) {
    const report = await page.locator("#report").innerText();
    throw new Error("Match renderer browser test timed out. " + report + " Page errors: " + pageErrors.join(" | ") + " Console errors: " + consoleErrors.join(" | ") + " Failed requests: " + failedRequests.join(" | "));
  }

  await page.locator("#preview").screenshot({ path: "/tmp/pitch11-match-renderer-preview.png" });
  const resultState = await page.locator("body").getAttribute("data-result");
  const reportText = await page.locator("#report").innerText();
  if (resultState !== "pass") throw new Error("Match renderer integration failed: " + reportText + " Page errors: " + pageErrors.join(" | "));
  const report = JSON.parse(reportText);
  assert.equal(report.status, "ready");
  assert.equal(report.desktop.source, "mixamo-fbx");
  assert.equal(report.desktop.playerCount, 22);
  assert.equal(report.desktop.officialCount, 4);
  assert.equal(report.desktop.totalCharacters, 26);
  assert.equal(report.desktop.visibleCount, 26);
  assert.equal(report.desktop.animatedCount, 26);
  assert.equal(report.desktop.visibleMeshesPerCharacter, 1);
  assert.ok(report.desktop.triangleCount > 0);
  assert.ok(report.desktop.coreClips.some(name => /offensive idle/i.test(name)));
  assert.equal(report.mobile.source, "mixamo-glb-mobile");
  assert.equal(report.mobile.playerCount, 22);
  assert.equal(report.mobile.officialCount, 4);
  assert.equal(report.mobile.totalCharacters, 26);
  assert.equal(report.mobile.visibleCount, 26);
  assert.equal(report.mobile.animatedCount, 26);
  assert.equal(report.mobile.visibleSkinnedMeshesPerPlayer, 1);
  assert.equal(report.mobile.visibleMeshesPerCharacter, 1);
  assert.equal(report.mobile.originalMeshesVisible, 0);
  assert.ok(report.mobile.triangleCount > 0 && report.mobile.triangleCount < report.desktop.triangleCount);
  assert.ok(report.mobile.coreClips.some(name => /offensive idle/i.test(name)));
  assert.deepEqual(failedRequests, [], "Match renderer must not fail local asset requests: " + failedRequests.join(" | "));
  assert.deepEqual(pageErrors, [], "Match renderer must not emit uncaught browser errors: " + pageErrors.join(" | "));
  console.log("Match renderer browser smoke test passed: " + JSON.stringify(report));
} finally {
  await browser.close();
}
