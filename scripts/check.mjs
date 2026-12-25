import { verifyGraphics } from "./check-graphics.mjs";
import { verifyUI } from "./verify-ui.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("docs/screenshots", { recursive: true });
import { start } from "./local.mjs";
const server = await start("both", 5174, 5176, undefined, ":memory:");
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => console.log(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await verifyUI(page, () => page.goto("http://127.0.0.1:5174/"), server);

  await server.stopApi();
  await page.getByText("Backend unavailable").waitFor();
  await page.locator('[data-state="offline"]').waitFor();
  await page.getByRole("textbox").fill("Plan my day");
  assert(await button("Send message").isDisabled());
  await server.restart();
  await page.getByText("Backend connected").waitFor();
  await button("Send message").click();
  await page.getByText(/choose your next step/).waitFor();
  console.log("restart passed");
  await page.locator(".idle").waitFor();
  await button("New chat").click();
  await verifyGraphics(page);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
