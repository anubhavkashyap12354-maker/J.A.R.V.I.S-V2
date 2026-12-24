import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("docs/screenshots", { recursive: true });
import { start } from "./local.mjs";
const server = await start("both", 5174, 5176);
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  for (const [width, height] of [
    [1920, 1200],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("http://127.0.0.1:5174/");
    await button("Plan my day").waitFor();
    await page.getByText("Backend connected").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert(
      await page
        .locator(".core .spin")
        .first()
        .evaluate((el) => getComputedStyle(el).animationName !== "none"),
    );
    assert(
      await page.evaluate(() =>
        ["body", "aside", ".workspace", ".dock"].every((s) => {
          const el = document.querySelector(s);
          return (
            el.scrollWidth <= el.clientWidth &&
            el.scrollHeight <= el.clientHeight
          );
        }),
      ),
    );
    await page.screenshot({ path: "docs/screenshots/home-" + width + ".png" });
    await button("Plan my day").click();
    await page.locator(".streaming").waitFor();
    await page.getByText(/Start with/).waitFor();
    await button("Stop generation").click();
    await page.getByText("Generation stopped").waitFor();
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(server.service.size, 0);
    await page.getByRole("textbox").fill("Brainstorm ideas");
    await page.keyboard.press("Enter");
    await page.getByText(/daily sketch prompt generator/).waitFor();
    await page.locator(".idle").waitFor();
    await page.screenshot({ path: "docs/screenshots/chat-" + width + ".png" });
    await button("Settings").click();
    await page.getByRole("combobox").selectOption("High");
    await page.getByLabel("Reduced motion").check();
    await page.getByLabel("Show sidebar").uncheck();
    await page.locator(".still.High.compact").waitFor();
    assert.equal(
      await page
        .locator(".core .spin")
        .first()
        .evaluate((el) => getComputedStyle(el).animationPlayState),
      "paused",
    );
    await button("Reset conversation").click();
    await button("Expand sidebar").click();
    await button("Plan my day").waitFor();
    const latest = page.locator("article").last();
    const submit = async (text, expected) => {
      await page.getByRole("textbox").fill(text);
      await page.keyboard.press("Enter");
      await latest.getByText(expected, { exact: true }).waitFor();
    };
    await button("Calculator").click();
    assert.equal(await page.getByRole("textbox").inputValue(), "/calc ");
    await submit("/calc 15% of 200", "30");
    await button("System").click();
    await latest.getByText("Available memory").waitFor();
    assert.match(await latest.innerText(), /GiB/);
    await page.screenshot({
      path: "docs/screenshots/system-" + width + ".png",
    });
    await button("Tasks").click();
    await latest.getByText("Add task").waitFor();
    await submit("add task: Read chapter", "○ Read chapter");
    await latest.getByText("Complete").click();
    await latest.getByText("Reopen").waitFor();
    await latest.getByText("Clear tasks").click();
    await latest.getByText("Cancel").click();
    await latest.getByText("No action taken.").waitFor();
    await button("Tasks").click();
    await latest.getByText("Reopen").waitFor();
    await latest.getByText("Clear tasks").click();
    await latest.getByText("Confirm").click();
    await latest.getByText("No tasks yet.").waitFor();
    await submit("/note add Ocean sketch", "Ocean sketch");
    await button("New chat").click();
    await button("Notes").click();
    await latest.getByText("Ocean sketch").waitFor();
    await latest.getByText("Delete").click();
    await latest.getByText("Confirm").click();
    await latest.getByText(/deleted\./).waitFor();
    await button("New chat").click();
    console.log(width, "passed");
  }
  await server.stopApi();
  await page.getByText("Backend unavailable").waitFor();
  await page.getByRole("textbox").fill("Plan my day");
  assert(await button("Send message").isDisabled());
  await server.restart();
  await page.getByText("Backend connected").waitFor();
  await button("Send message").click();
  await page.getByText(/choose your next step/).waitFor();
  console.log("restart passed");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
