import assert from "node:assert/strict";
export async function verifyUI(page, open, server, prefix = "") {
  const button = (name) => page.getByRole("button", { name, exact: true });
  for (const [width, height] of [
    [1920, 1200],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await open();
    await button("Plan my day").waitFor();
    await page.getByText("Backend connected").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(
      () => Number(document.querySelector("canvas")?.dataset.frames) > 5,
    );
    const perf = await page.evaluate(async () => {
      const c = document.querySelector("canvas"),
        g = c.getContext("webgl2");
      const renderer = g.getParameter(
        g.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ??
          g.RENDERER,
      );
      const start = performance.now(),
        n = Number(c.dataset.frames);
      await new Promise((resolve) => setTimeout(resolve, 8000));
      return {
        renderer,
        frames: Number(c.dataset.frames) - n,
        ms: performance.now() - start,
        quality: document.querySelector("[data-quality]")?.dataset.quality,
      };
    });
    console.log(width, perf);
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
    await page.screenshot({
      path: "docs/screenshots/" + prefix + "home-" + width + ".png",
    });
    await button("Plan my day").click();
    await page.locator('[data-state="processing"]').waitFor();
    await page.locator('[data-state="generating"]').waitFor();
    await page.getByText(/Start with/).waitFor();
    await button("Stop generation").click();
    await page.getByText("Generation stopped").waitFor();
    await page.locator('[data-state="cancelled"]').waitFor();
    await new Promise((r) => setTimeout(r, 200));
    if (server) assert.equal(server.service.size, 0);
    await page.getByRole("textbox").fill("Brainstorm ideas");
    await page.keyboard.press("Enter");
    await page.getByText(/daily sketch prompt generator/).waitFor();
    await page.locator(".idle").waitFor();
    await page.screenshot({
      path: "docs/screenshots/" + prefix + "chat-" + width + ".png",
    });
    await button("Settings").click();
    await page.getByLabel("Animation intensity").selectOption("High");
    await page.getByLabel("Reduced motion").check();
    await page.getByLabel("Show sidebar").uncheck();
    await page.locator(".still.High.compact").waitFor();
    assert.equal(
      await page.locator(".visual").getAttribute("data-motion"),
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
    await submit("/date", /[A-Za-z]+day, /);
    await submit("/time", /[AP]M · /);
    await button("Calculator").click();
    assert.equal(await page.getByRole("textbox").inputValue(), "/calc ");
    await submit("/calc 15% of 200", "30");
    await button("System").click();
    await latest.getByText("Available memory").waitFor();
    assert.match(await latest.innerText(), /GiB/);
    await page.screenshot({
      path: "docs/screenshots/" + prefix + "system-" + width + ".png",
    });
    await button("Tasks").click();
    await latest.getByText("Add task").waitFor();
    await submit("add task: Read chapter", "○ Read chapter");
    await latest.getByText("Complete").click();
    await latest.getByText("Reopen").waitFor();
    await latest.getByText("Clear tasks").click();
    await page.locator('[data-state="confirmation"]').waitFor();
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
}
