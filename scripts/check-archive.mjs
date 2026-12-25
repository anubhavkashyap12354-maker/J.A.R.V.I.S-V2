import { fork } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { start } from "./local.mjs";
if (process.send) {
  const app = await start("both", 5174, 5176);
  process.on("message", async () => {
    await app.close();
    process.exit(0);
  });
  process.send("ready");
} else {
  const dir = mkdtempSync(join(tmpdir(), "jarvis-qa-"));
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  let child;
  async function boot() {
    child = fork(new URL(import.meta.url), [], {
      windowsHide: true,
      env: { ...process.env, JARVIS_DATA_DIR: dir },
    });
    await Promise.race([
      once(child, "message"),
      once(child, "exit").then(() => {
        throw Error("Startup failed");
      }),
    ]);
    console.log(
      "Backend PID",
      child.pid,
      "DB bytes",
      statSync(join(dir, "archive.sqlite")).size,
    );
  }
  async function stop() {
    if (child?.connected) {
      const end = once(child, "exit");
      child.send("stop");
      await end;
    }
  }
  try {
    await boot();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });
    page.setDefaultTimeout(8500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const dialog = page.getByRole("dialog");
    const open = async () => {
      await page.goto("http://127.0.0.1:5174/");
      await page.getByText("Backend connected").waitFor();
      await click("Memory Archive");
    };
    const tab = (name) =>
      dialog.locator(".arc-tabs button").filter({ hasText: name }).click();
    const see = (t) => dialog.getByText(t, { exact: true }).first().waitFor();
    const send = async (text, expected) => {
      await page.getByLabel("Message", { exact: true }).fill(text);
      await click("Send message");
      await page
        .locator(".tool")
        .last()
        .getByText(expected, { exact: true })
        .first()
        .waitFor();
    };
    await open();
    await page.getByLabel("Save simulated chats").check();
    await see("History preference saved.");
    await click("Close archive");
    await click("Plan my day");
    await page.getByText(/choose your next step/).waitFor();
    await page.locator(".idle").waitFor();
    await send(
      "/remember Use metric units for distance and temperature.",
      "Memory #1 saved locally.",
    );
    await send(
      "/memory label 1 Preferences|units, measurement",
      "Labels updated.",
    );
    await send(
      "/remember Reserve Friday afternoons for the robotics project.",
      "Memory #2 saved locally.",
    );
    await send("/memory label 2 Projects|robotics", "Labels updated.");
    await send(
      "/remember Start each study session with a short review.",
      "Memory #3 saved locally.",
    );
    await send("/memory label 3 Learning|study, routine", "Labels updated.");
    await send("/task add Review navigation sketches", "Task #1 added.");
    await send("/note add Compare two orbit designs", "Note #1 added.");
    await page.goto("about:blank");
    await stop();
    await boot();
    await open();
    await see("Start each study session with a short review.");
    await see("Use metric units for distance and temperature.");
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [
      [1280, 720],
      [1920, 1200],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(350);
      await page.screenshot({
        path: "docs/screenshots/archive-" + width + ".png",
      });
    }
    await page.getByPlaceholder("Search memories").fill("robot");
    await dialog.locator("article").nth(1).waitFor({ state: "detached" });
    await see("Reserve Friday afternoons for the robotics project.");
    await click("Edit");
    await dialog.locator("textarea").fill("Review robotics project");
    await click("Save");
    await see("Review robotics project");
    await click("Delete");
    await click("Cancel");
    await see("No action taken.");
    await click("Delete");
    await click("Confirm");
    await see("No matching records.");
    await tab("tasks");
    await see("Review navigation sketches");
    await tab("notes");
    await see("Compare two orbit designs");
    await tab("conversations");
    await see("Plan my day");
    await click("View conversation");
    await dialog.getByText(/choose your next step/).waitFor();
    await page.screenshot({ path: "docs/screenshots/archive-history.png" });
    await click("Resume chat");
    await page.getByText(/choose your next step/).waitFor();
    await click("Memory Archive");
    await click("Create backup");
    await dialog.getByText(/backup.sqlite/).waitFor();
    await click("Export JSON");
    await dialog.getByText(/export.json/).waitFor();
    for (const file of [
      "archive.sqlite",
      "jarvis-backup.sqlite",
      "jarvis-export.json",
    ])
      console.log(file, statSync(join(dir, file)).size);
    await click("Clear stored data");
    await click("Confirm");
    await see("Cleared.");
    await dialog.getByText(/No memories yet/).waitFor();
    assert.deepEqual(errors, []);
    console.log("Archive restart and management checks passed");
  } finally {
    await browser.close();
    await stop();
    rmSync(dir, { recursive: true, force: true });
  }
}
