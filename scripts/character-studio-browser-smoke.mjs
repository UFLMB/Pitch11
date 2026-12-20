import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  const pageErrors = [], consoleErrors = [], failedRequests = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("requestfailed", request => failedRequests.push(request.url() + " :: " + (request.failure()?.errorText || "request failed")));
  await page.goto(new URL("character-studio.html", baseUrl).href, { waitUntil: "domcontentloaded" });
  try {
    await page.waitForFunction(() => {
      const status = document.querySelector("#status")?.textContent || "";
      return status.startsWith("GENERATED") || status.startsWith("SOURCE LOAD FAILED");
    }, undefined, { timeout: 60000 });
  } catch (waitError) {
    const status = await page.locator("#status").innerText();
    const details = await page.locator("#error").innerText();
    throw new Error("Character source load timed out. Status: " + status + "\\nDetails: " + details + "\\nPage errors: " + pageErrors.join(" | ") + "\\nConsole errors: " + consoleErrors.join(" | ") + "\\nFailed requests: " + failedRequests.join(" | "));
  }

  const status = await page.locator("#status").innerText();
  const report = await page.locator("#report").innerText();
  console.log("Generated character report: " + report.replace(/\\s+/g, " ").trim());
  await page.screenshot({ path: "/tmp/pitch11-character-studio-preview.png", fullPage: true });
  if (!status.startsWith("GENERATED")) {
    const details = await page.locator("#error").innerText();
    throw new Error("Character source did not generate. Status: " + status + "\\nDetails: " + details + "\\nPage errors: " + pageErrors.join(" | ") + "\\nConsole errors: " + consoleErrors.join(" | ") + "\\nFailed requests: " + failedRequests.join(" | "));
  }
  assert.match(report, /Skeleton bones\s*\d+/);
  assert.match(report, /Skinned geometry parts\s*[1-9]\d*/);
  assert.match(report, /Visible mesh objects\s*1/);
  assert.match(report, /Material groups \/ draw calls\s*[1-9]\d*/);
  assert.match(report, /Vertices\s*[1-9]\d*/);
  assert.equal(await page.locator("#export").isEnabled(), true);

  await page.locator("#idleTest").click();
  await page.waitForFunction(() => (document.querySelector("#status")?.textContent || "").startsWith("ANIMATION TEST ·"), undefined, { timeout: 30000 });
  await page.locator("#stopTest").click();

  const setRange = (selector, value) => page.locator(selector).evaluate((element, nextValue) => {
    element.value = String(nextValue);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
  await setRange("#timeline", 0);
  const bindRotation = await page.locator("#rotX").inputValue();
  await setRange("#rotX", 25);
  await page.locator("#resetBone").click();
  assert.equal(await page.locator("#rotX").inputValue(), bindRotation, "Reset bone should restore its Mixamo bind-pose rotation.");
  await page.locator("#capturePose").click();
  await setRange("#timeline", 1);
  await setRange("#rotX", 25);
  await setRange("#posX", 0.05);
  await page.locator("#capturePose").click();
  assert.equal(await page.locator("#posX").isEnabled(), true, "Custom animation position controls should be enabled.");
  await page.locator("#playCustom").click();
  await page.waitForFunction(() => (document.querySelector("#status")?.textContent || "").startsWith("CUSTOM ANIMATION ·"), undefined, { timeout: 10000 });

  const downloadPromise = page.waitForEvent("download", { timeout: 30000 });
  await page.locator("#exportAnimation").click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  assert.ok(downloadPath, "Animated GLB download should be materialized by Chromium.");
  assert.match(download.suggestedFilename(), /\.glb$/i);
  const glb = await readFile(downloadPath);
  assert.equal(glb.toString("ascii", 0, 4), "glTF", "Animated export must be a binary glTF file.");
  const jsonLength = glb.readUInt32LE(12);
  assert.equal(glb.readUInt32LE(16), 0x4e4f534a, "GLB must start with a JSON chunk.");
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString("utf8").trim());
  assert.ok(gltf.meshes?.length, "Animated GLB must contain generated meshes.");
  assert.ok(gltf.skins?.length, "Animated GLB must retain the character skin.");
  assert.ok(gltf.animations?.some(animation => animation.channels?.length), "Animated GLB must contain animation channels.");

  assert.deepEqual(pageErrors, [], "Character Studio must not emit uncaught browser errors: " + pageErrors.join(" | "));
  assert.deepEqual(failedRequests, [], "Character Studio must not fail local asset requests: " + failedRequests.join(" | "));
  console.log("Character Studio browser smoke test passed: FBX rig load, generated skinned mesh, Mixamo idle preview, custom pose authoring, animation playback, and GLB download.");
} finally {
  await browser.close();
}
