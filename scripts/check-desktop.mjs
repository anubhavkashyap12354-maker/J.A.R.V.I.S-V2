// Test-only WebView2 connection. The app itself never enables a debugger.
import { chromium } from "playwright-core";
import { verifyUI } from "./verify-ui.mjs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { writeFile, access } from "node:fs/promises";
const port = Number(process.argv[2]);
assert(port > 1024 && port < 65536);
const mark = async (name) => writeFile(".cache/" + port + "-" + name, "ok");
async function until(fn) {
  for (let i = 0; i < 120; i++) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    await delay(250);
  }
  throw Error("Native window timeout");
}
const browser = await until(() =>
  chromium.connectOverCDP("http://127.0.0.1:" + port, { timeout: 1500 }),
);
try {
  const page = await until(() =>
    browser
      .contexts()
      .flatMap((c) => c.pages())
      .find((p) => /^https?:\/\/tauri\.localhost\//.test(p.url())),
  );
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  await page.getByText("Backend connected").waitFor();
  assert(await page.evaluate(() => !!window.__TAURI_INTERNALS__));
  await mark("idle");
  await delay(1800);
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await verifyUI(
    page,
    async () => {
      await page.reload();
    },
    null,
    "native-",
  );
  await mark("crash");
  await page.getByText("Backend unavailable").waitFor();
  await page.getByRole("button", { name: "Reconnect" }).click();
  await page.getByText("Backend connected").waitFor();
  await page.getByRole("button", { name: "Tasks", exact: true }).click();
  await page.getByText("No tasks yet.").waitFor();
  await page.getByRole("button", { name: "Hide to tray" }).click();
  await mark("hidden");
  await until(async () => {
    await access(".cache/" + port + "-shown");
    return true;
  });
  assert.deepEqual(errors, []);
  console.log("WebView2 offline checks, backend recovery and hide passed");
} finally {
  await browser.close();
}
