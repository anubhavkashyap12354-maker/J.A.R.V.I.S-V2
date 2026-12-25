import assert from "node:assert/strict";
export async function verifyGraphics(page) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const state = (s) =>
    page.locator('.visual[data-state="' + s + '"]').waitFor();
  const field = page.getByRole("textbox");
  await click("Settings");
  for (const name of ["Low", "High", "Balanced"]) {
    await page.getByLabel("Graphics quality").selectOption(name);
    await page.locator('[data-quality="' + name + '"]').waitFor();
  }
  await page.getByLabel("Reduced motion").check();
  await click("Close settings");
  const frames = () =>
    page.locator("canvas").evaluate((el) => el.dataset.frames);
  await page.waitForTimeout(300);
  const n = await frames();
  await page.waitForTimeout(500);
  assert.equal(await frames(), n);
  await click("Settings");
  await page.getByLabel("Reduced motion").uncheck();
  await click("Close settings");
  await page.waitForTimeout(350);
  assert.notEqual(await frames(), n);
  await page.locator(".view").press("ArrowRight");
  await click("Reset view");
  await click("Expand visualization");
  await page.locator(".expanded canvas").waitFor();
  await page.waitForTimeout(750);
  await page.screenshot({ path: "docs/screenshots/expanded.png" });
  await page.keyboard.press("Escape");
  await click("Minimal mode");
  assert.equal(await page.locator("canvas").count(), 0);
  await page.screenshot({ path: "docs/screenshots/minimal.png" });
  await click("Exit minimal mode");
  await field.fill("/calc 1/0");
  await state("receiving");
  await field.press("Enter");
  await state("error");
  await click("Command history");
  await click("/calc 1/0");
  assert.equal(await field.inputValue(), "/calc 1/0");
  await field.fill("/calc 12*12");
  await field.press("Enter");
  await state("executing");
  await state("success");
  await click("New chat");
  await page
    .locator("canvas")
    .evaluate((el) =>
      el.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(),
    );
  await page.getByText("2D fallback").waitFor();
  await field.fill("/calc 2^8");
  await field.press("Enter");
  await page.getByText("256", { exact: true }).waitFor();
  await page.screenshot({ path: "docs/screenshots/fallback.png" });
  await page.addInitScript(() =>
    Object.defineProperty(window, "WebGL2RenderingContext", {
      value: undefined,
    }),
  );
  await page.reload();
  await page.getByText("2D fallback").waitFor();
  await page.getByText("Backend connected").waitFor();
  console.log("Graphics, fallback and history passed");
}
