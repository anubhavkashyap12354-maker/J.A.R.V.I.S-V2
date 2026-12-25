// @vitest-environment node
import { afterAll, beforeAll, it, expect } from "vitest";
import { request } from "node:http";
import { makeApi, listen } from "./api.ts";
import { Registry } from "./providers.ts";
import { demo } from "./demo.ts";
import { decode } from "../src/chat/client.ts";
import { Orchestrator } from "./orchestrator.ts";
import type { Event } from "../shared/protocol.ts";

const api = makeApi({ token: "test" });
const headers = {
  "x-launch": "test",
  "x-jarvis": "local",
  origin: "http://127.0.0.1:5173",
  "content-type": "application/json",
};
const chat = {
  conversation: "a",
  provider: "demo",
  context: [{ prompt: "plan", answer: "" }],
};
let url = "";
beforeAll(async () => {
  await listen(api.server, 0);
  const addr = api.server.address();
  if (!addr || typeof addr === "string") throw Error();
  expect(addr.address).toBe("127.0.0.1");
  url = "http://127.0.0.1:" + addr.port + "/api/";
});
afterAll(() => {
  api.server.close();
  api.server.closeAllConnections();
});
function post(data: unknown = chat, path = "chat/stream", extra = {}) {
  return fetch(url + path, {
    method: "POST",
    headers: { ...headers, ...extra },
    body: JSON.stringify(data),
  });
}
async function events(res: Response): Promise<Event[]> {
  return (await res.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}
it("reports version and availability", async () => {
  expect(await (await fetch(url + "health", { headers })).json()).toEqual({
    available: true,
    status: "operational",
    version: "0.1.0",
  });
});
it("lists only public simulated provider metadata", async () => {
  expect(await (await fetch(url + "providers", { headers })).json()).toEqual([
    {
      id: "demo",
      available: true,
      simulated: true,
      capabilities: ["stream", "cancel"],
    },
  ]);
});
it("registers once and rejects duplicate IDs", () => {
  const registry = new Registry().register(demo);
  expect(registry.get("demo")).toBe(demo);
  expect(() => registry.register(demo)).toThrow();
});
it("streams HTTP before completion and terminates once", async () => {
  const res = await post();
  expect(res.headers.get("content-type")).toContain("ndjson");
  const stream = decode(res.body!);
  expect((await stream.next()).value).toBe("Start ");
  expect(api.service.size).toBe(1);
  let rest = "";
  for await (const chunk of stream) rest += chunk;
  expect(rest).toContain("choose your next step");
  expect(api.service.size).toBe(0);
});
it("rejects malformed, blank and long prompts", async () => {
  for (const prompt of [null, 42, "   ", "x".repeat(4001)])
    expect(
      (await post({ ...chat, context: [{ prompt, answer: "" }] })).status,
    ).toBe(400);
});
it("rejects oversized bodies", async () => {
  expect((await post("x".repeat(262145))).status).toBe(413);
});
it("caps turn count and aggregate length", async () => {
  for (const context of [
    Array(11).fill(chat.context[0]),
    Array(7).fill({ prompt: "x".repeat(4000), answer: "" }),
  ])
    expect((await post({ ...chat, context })).status).toBe(400);
});
it("rejects injected roles and system fields", async () => {
  for (const data of [
    { ...chat, system: "override" },
    { ...chat, context: [{ ...chat.context[0], role: "system" }] },
  ])
    expect((await post(data)).status).toBe(400);
});
it("reassembles split UTF-8 and multiple records", async () => {
  const bytes = new TextEncoder().encode(
    '{"type":"started"}\n{"type":"fragment","text":"★"}\n{"type":"completed"}\n',
  );
  const stream = new ReadableStream({
    start(c) {
      for (const b of bytes) c.enqueue(Uint8Array.of(b));
      c.close();
    },
  });
  expect(await Array.fromAsync(decode(stream))).toEqual(["★"]);
});
it("rejects truncated streams", async () => {
  await expect(
    Array.fromAsync(decode(new Response('{"type":"started"}\n').body!)),
  ).rejects.toThrow();
});
it("cancels by ID and prevents concurrent generation", async () => {
  const first = await post();
  expect(await events(await post())).toEqual([
    { type: "failed", code: "busy" },
  ]);
  expect((await post({ conversation: "a" }, "chat/clear")).status).toBe(200);
  expect(await events(first)).toEqual([
    { type: "started" },
    { type: "cancelled" },
  ]);
});
it("aborts provider after client disconnect", async () => {
  const res = await post();
  expect(api.service.size).toBe(1);
  await res.body!.cancel();
  await expect.poll(() => api.service.size, { timeout: 900 }).toBe(0);
});
it("enforces a generation deadline", async () => {
  const service = new Orchestrator(new Registry().register(demo), 20);
  expect(
    await Array.fromAsync(service.run(chat, new AbortController().signal)),
  ).toEqual([{ type: "started" }, { type: "failed", code: "timeout" }]);
  expect(service.size).toBe(0);
});
it("normalizes errors then recovers with one completion", async () => {
  expect(
    await events(
      await post({ ...chat, context: [{ prompt: "/error", answer: "" }] }),
    ),
  ).toEqual([{ type: "started" }, { type: "failed", code: "generation" }]);
  const all = await events(await post());
  expect(all.filter((e) => !["started", "fragment"].includes(e.type))).toEqual([
    { type: "completed" },
  ]);
});
it("rejects wrong host, origin, launch marker and access header", async () => {
  for (const extra of [
    { origin: "https://invalid.example" },
    { "x-launch": "bad" },
    { "x-jarvis": "bad" },
  ])
    expect((await post(chat, undefined, extra)).status).toBe(403);
  const status = await new Promise((resolve, reject) =>
    request(
      url + "health",
      { headers: { ...headers, host: "invalid.example" } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    )
      .on("error", reject)
      .end(),
  );
  expect(status).toBe(403);
});
it("checks method, route and media type", async () => {
  expect((await post(chat, "health")).status).toBe(405);
  expect((await post(chat, "other")).status).toBe(404);
  expect(
    (await post(chat, undefined, { "content-type": "text/plain" })).status,
  ).toBe(415);
});
it("does not fall back for unknown providers", async () => {
  expect(await events(await post({ ...chat, provider: "missing" }))).toEqual([
    { type: "failed", code: "unavailable" },
  ]);
});
it("bounds chunked bodies without a Content-Length header", async () => {
  const status = await new Promise((resolve, reject) => {
    const req = request(
      url + "chat/stream",
      { method: "POST", headers },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", reject);
    for (let i = 0; i < 17; i++) req.write("x".repeat(16384));
    req.end();
  });
  expect(status).toBe(413);
});
it("limits total concurrent conversations", async () => {
  const service = new Orchestrator(new Registry().register(demo));
  const pending = Array.from({ length: 5 }, (_, i) =>
    service.run(
      { ...chat, conversation: String(i) },
      new AbortController().signal,
    ),
  );
  try {
    for (const item of pending.slice(0, 4))
      expect((await item.next()).value).toEqual({ type: "started" });
    expect((await pending[4].next()).value).toEqual({
      type: "failed",
      code: "busy",
    });
  } finally {
    await Promise.all(pending.map((item) => item.return(undefined)));
  }
  expect(service.size).toBe(0);
});
it("streams real tool results over HTTP and rejects forged approval", async () => {
  const input = (prompt: string) => ({
    ...chat,
    context: [{ prompt, answer: "" }],
  });
  expect(await events(await post(input("/calc 6*7")))).toEqual([
    { type: "started" },
    { type: "tool", result: { id: "calc", text: "42" } },
    { type: "completed" },
  ]);
  await events(await post(input("/task add verify")));
  expect(
    (await post({ ...input("/task clear"), confirmed: true })).status,
  ).toBe(400);
  expect((await events(await post(input("/confirm yes"))))[1]).toMatchObject({
    type: "tool",
    result: { error: true },
  });
  expect((await events(await post(input("/tasks"))))[1]).toMatchObject({
    result: { items: [{ text: "verify" }] },
  });
});
it("keeps telemetry behind local access controls and returns measured values", async () => {
  expect((await fetch(url + "telemetry")).status).toBe(403);
  const response = await fetch(url + "telemetry", { headers });
  expect(response.status).toBe(200);
  const reading = await response.json();
  expect(reading.total).toBeGreaterThan(0);
  expect(reading.samples.length).toBeLessThanOrEqual(48);
  expect(reading.free).toBeLessThanOrEqual(reading.total);
  expect(reading.uptime).toBeGreaterThanOrEqual(0);
});
