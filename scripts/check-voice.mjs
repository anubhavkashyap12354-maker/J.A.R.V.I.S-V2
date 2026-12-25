import { start } from "./local.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const server = await start("both", 5174, 5176, undefined, ":memory:");
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const state = (s) => page.locator('[data-state="' + s + '"]').waitFor();
  const shot = async (name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: "docs/screenshots/voice-" + name + ".png" });
  };
  const ready = async () => {
    await page.getByText("Backend connected").waitFor();
    await page.waitForFunction(
      () => Number(document.querySelector("canvas")?.dataset.frames) > 8,
    );
  };
  await page.goto("http://127.0.0.1:5174/");
  await ready();
  await click("Voice Control Center");
  await page.getByText("Preferences saved on this device").waitFor();
  await page.waitForTimeout(600);
  console.log(
    "Edge",
    browser.version(),
    await page.locator(".v-cap").innerText(),
    await page
      .getByLabel("Local voice", { exact: true })
      .locator("option")
      .allTextContents(),
  );
  await shot("center");
  await page.setViewportSize({ width: 1920, height: 1200 });
  await shot("wide");
  await page.getByLabel("Show live waveform").uncheck();
  await page.getByLabel("Read new replies aloud").check();
  await page.getByText("Preferences saved on this device").waitFor();
  await page.setViewportSize({ width: 1280, height: 720 });
  // The mock context has no hardware source or audio output.
  await page.addInitScript(() => {
    class Mock {
      static async available(o) {
        return o.processLocally ? "available" : "unavailable";
      }
      get processLocally() {
        return this.flag;
      }
      set processLocally(v) {
        this.flag = v;
      }
      start(track) {
        if (!this.processLocally || track.kind !== "audio") throw Error();
        window.rec = this;
      }
      stop() {}
      abort() {
        window.aborted = true;
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Mock });
    navigator.mediaDevices.getUserMedia = async () => {
      window.stream = new AudioContext().createMediaStreamDestination().stream;
      return window.stream;
    };
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [
          { localService: true, name: "Test", lang: "en-US", voiceURI: "mock" },
        ],
        addEventListener() {},
        removeEventListener() {},
        speak(u) {
          window.output = u;
          u.onstart();
        },
        cancel() {
          window.stopped = true;
        },
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {},
    });
  });
  await page.reload();
  await ready();
  await page.evaluate(() => {
    const badge = document.createElement("div");
    badge.innerText = "VOICE TEST  /  SIMULATED EVENTS · NO DEVICE AUDIO";
    badge.style.cssText =
      "position:fixed;left:50%;top:72px;transform:translateX(-50%);z-index:10000;background:#1a2738;color:#f8ce89;font:11px monospace;padding:6px 12px;border-radius:6px";
    document.body.append(badge);
  });
  await click("Push to talk");
  await state("listening");
  await shot("listening");
  console.log(
    "Mock listening sample",
    await page.evaluate(async () => {
      const c = document.querySelector("canvas"),
        start = performance.now(),
        first = Number(c.dataset.frames);
      await new Promise((r) => setTimeout(r, 5000));
      return {
        frames: Number(c.dataset.frames) - first,
        ms: performance.now() - start,
        quality: document.querySelector("[data-quality]")?.dataset.quality,
      };
    }),
  );
  const result = (text, final) =>
    page.evaluate(
      ([transcript, isFinal]) =>
        window.rec.onresult({ results: [{ 0: { transcript }, isFinal }] }),
      [text, final],
    );
  await result("Calculate seven times", false);
  await state("transcribing");
  await shot("transcribing");
  await result("Calculate seven times eight.", true);
  const field = page.getByLabel("Message", { exact: true });
  assert.equal(await field.inputValue(), "/calc 7 * 8");
  assert.equal(await page.locator(".tool").count(), 0);
  assert.equal(
    await page.evaluate(() => window.stream.getTracks()[0].readyState),
    "ended",
  );
  await click("Send message");
  await state("speaking");
  await shot("speaking");
  await click("Stop speech");
  assert(await page.evaluate(() => window.stopped));
  await field.fill("/task add Keep");
  await click("Send message");
  await state("speaking");
  await click("Stop speech");
  await click("Push to talk");
  await result("Delete task 1.", true);
  assert.equal(await field.inputValue(), "Delete task 1");
  await click("Send message");
  await state("confirmation");
  await click("Cancel");
  await state("speaking");
  await click("Stop speech");
  await field.fill("/tasks");
  await click("Send message");
  await page.locator(".tool").last().getByText("○ Keep").waitFor();
  await click("Stop speech");
  assert.deepEqual(errors, []);
  console.log(
    "Simulated input, editable draft, output, confirmation and cleanup passed",
  );
} finally {
  await browser.close();
  await server.close();
}
