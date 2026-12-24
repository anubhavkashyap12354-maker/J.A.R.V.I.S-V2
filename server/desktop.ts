import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { listen, makeApi } from "./api.ts";
import { host, webPort } from "./config.ts";
import { bodyLimit } from "../shared/protocol.ts";

// Only the parent can supply the first frame. Do not listen before containment.
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
const pending = new Map<string, AbortController>();
const token = randomUUID();
const { server } = makeApi({ token });
let base = "";
let paired = false;
const send = (id: string, event: unknown) =>
  process.stdout.write(JSON.stringify({ id, event }) + "\n");
const headers = {
  "content-type": "application/json",
  "x-jarvis": "local",
  "x-launch": token,
  origin: "http://" + host + ":" + webPort,
};
const boot = setTimeout(() => process.exit(1), 10000);
function shutdown() {
  for (const task of pending.values()) task.abort();
  server.close(() => process.exit(0));
  server.closeAllConnections();
  setTimeout(() => process.exit(1), 1500).unref();
}
input.on("close", shutdown);
process.stdout.on("error", shutdown);
async function start() {
  await listen(server, 0);
  const address = server.address();
  if (!address || typeof address === "string" || address.address !== host)
    throw Error();
  base = "http://" + host + ":" + address.port + "/api/";
  const health = await fetch(base + "health", { headers, redirect: "error" });
  if (!health.ok || !(await health.json()).available) throw Error();
  clearTimeout(boot);
  send("ready", true);
}
async function forward(id: string, kind: "stream" | "clear", body: string) {
  const controller = new AbortController();
  pending.set(id, controller);
  try {
    const result = await fetch(base + "chat/" + kind, {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    });
    if (!result.ok || !result.body) throw Error();
    if (kind === "clear") {
      await result.text();
      send(id, { type: "completed" });
      return;
    }
    const lines = createInterface({
      input: (await import("node:stream")).Readable.fromWeb(
        result.body as import("node:stream/web").ReadableStream<Uint8Array>,
      ),
      crlfDelay: Infinity,
    });
    lines.on("error", () => lines.close());
    for await (const line of lines) {
      const event = JSON.parse(line);
      send(id, event);
      if (["completed", "failed", "cancelled"].includes(event.type)) return;
    }
    throw Error();
  } catch {
    send(
      id,
      controller.signal.aborted
        ? { type: "cancelled" }
        : { type: "failed", code: "transport" },
    );
  } finally {
    pending.delete(id);
  }
}
input.on("line", (line) => {
  try {
    const { kind, id, data } = JSON.parse(line);
    if (!paired) {
      if (kind !== "start") return shutdown();
      paired = true;
      void start().catch(() => process.exit(1));
      return;
    }
    if (kind === "quit") return shutdown();
    if (typeof id !== "string" || !/^[-a-zA-Z0-9]{1,64}$/.test(id)) return;
    if (kind === "cancel") {
      pending.get(id)?.abort();
      return;
    }
    if (pending.has(id)) return;
    const body = JSON.stringify(data);
    if (
      !base ||
      !["stream", "clear"].includes(kind) ||
      pending.size >= 8 ||
      Buffer.byteLength(body) > bodyLimit
    ) {
      send(id, { type: "failed", code: "invalid" });
      return;
    }
    void forward(id, kind, body);
  } catch {
    shutdown();
  }
});
