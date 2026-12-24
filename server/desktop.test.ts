// @vitest-environment node
import { it, expect } from "vitest";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
function backend() {
  const proc = spawn(process.execPath, ["server/desktop.ts"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const exit = once(proc, "exit");
  const reader = createInterface({ input: proc.stdout })[
    Symbol.asyncIterator
  ]();
  const next = async () => JSON.parse((await reader.next()).value ?? "null");
  const write = (kind: string, id = "a", prompt = "Plan my day") =>
    proc.stdin.write(
      JSON.stringify({
        kind,
        id,
        data: {
          provider: "demo",
          conversation: "test",
          context: [{ prompt, answer: "" }],
        },
      }) + "\n",
    );
  return { proc, exit, next, write };
}
it("gates desktop startup on the private pipe and exits on parent EOF", async () => {
  const { proc, exit, next, write } = backend();
  try {
    write("start");
    expect(await next()).toEqual({ id: "ready", event: true });
    proc.stdin.end();
    expect((await exit)[0]).toBe(0);
  } finally {
    proc.kill();
  }
});
it("denies unsupported pipe operations, streams and cancels without losing the next tool response", async () => {
  const { proc, exit, next, write } = backend();
  try {
    write("start");
    await next();
    write("shell");
    expect((await next()).event.type).toBe("failed");
    write("stream");
    expect((await next()).event.type).toBe("started");
    expect((await next()).event.type).toBe("fragment");
    write("cancel");
    let event;
    do {
      event = (await next()).event;
    } while (event.type === "fragment");
    expect(event.type).toBe("cancelled");
    await new Promise((resolve) => setTimeout(resolve, 100));
    write("stream", "b", "/calc 6*7");
    expect((await next()).event.type).toBe("started");
    expect((await next()).event.result.text).toBe("42");
    expect((await next()).event.type).toBe("completed");
    write("quit");
    expect((await exit)[0]).toBe(0);
  } finally {
    proc.kill();
  }
});
