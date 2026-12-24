// Exercise the staged runtime and compiled server with no PATH or global Node in the child.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
const proc = spawn(
  resolve("src-tauri/binaries/jarvis-node-x86_64-pc-windows-msvc.exe"),
  [resolve("dist-server/server/desktop.js")],
  {
    env: { SystemRoot: process.env.SystemRoot },
    windowsHide: true,
    timeout: 25000,
  },
);
const exited = once(proc, "exit");
const reader = createInterface({ input: proc.stdout })[Symbol.asyncIterator]();
const next = async () => JSON.parse((await reader.next()).value);
const write = (kind, id, data) =>
  proc.stdin.write(JSON.stringify({ kind, id, data }) + "\n");
let count = 0;
async function run(prompt) {
  const id = String(++count);
  write("stream", id, {
    provider: "demo",
    conversation: "check",
    context: [{ prompt, answer: "" }],
  });
  const events = [];
  do {
    const frame = await next();
    assert.equal(frame.id, id);
    events.push(frame.event);
  } while (!["completed", "cancelled", "failed"].includes(events.at(-1).type));
  assert.equal(events[0].type, "started");
  assert.equal(events.at(-1).type, "completed");
  return events;
}
const tool = async (prompt) => (await run(prompt))[1].result;
try {
  write("start");
  assert.deepEqual(await next(), { id: "ready", event: true });
  assert.equal((await tool("/calc 12*4")).text, "48");
  assert.match((await tool("/date")).text, /day,/);
  assert.match((await tool("/time")).text, /\d+:\d+/);
  assert.equal((await tool("/system")).metrics.length, 8);
  assert.equal((await tool("/task add Verify")).items.length, 1);
  assert.equal((await tool("/task complete 1")).items[0].done, true);
  const pending = await tool("/task clear");
  assert(pending.challenge);
  assert.equal((await tool("/confirm " + pending.challenge)).items.length, 0);
  await tool("/note add Native test");
  assert.equal((await tool("/note search Native")).items.length, 1);
  assert.equal((await tool("/note get 1")).text, "Native test");
  const remove = await tool("/note delete 1");
  assert(remove.challenge);
  assert.equal((await tool("/confirm " + remove.challenge)).items.length, 0);
  const events = await run("Plan my day");
  assert(events.filter((e) => e.type === "fragment").length > 5);
  write("quit");
  assert.equal((await exited)[0], 0);
  console.log(
    "Staged sidecar passed offline tool, streaming, confirmation and shutdown checks",
  );
} finally {
  proc.kill();
}
