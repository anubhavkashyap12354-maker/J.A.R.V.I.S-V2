import { desktop, online, clearNative, nativeStream } from "./desktop";
import { budget, type Exchange, type Event } from "../../shared/protocol";
import type { Provider } from "./types";
const headers = { "X-Jarvis": "local", "Content-Type": "application/json" };
export async function health(signal: AbortSignal) {
  try {
    if (desktop) return await online();
    const res = await fetch("/api/health", {
      headers,
      signal,
      cache: "no-store",
    });
    return res.ok && (await res.json()).available === true;
  } catch {
    return false;
  }
}
export async function* decode(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "",
    started = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw Error("Missing terminal event");
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n")) !== -1) {
        const event: Event = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (!started && event.type === "started") {
          started = true;
          continue;
        }
        if (
          started &&
          event.type === "fragment" &&
          typeof event.text === "string"
        ) {
          yield event.text;
          continue;
        }
        if (started && event.type === "tool") {
          yield event.result;
          continue;
        }
        if (started && event.type === "completed") return;
        if (event.type === "cancelled")
          throw new DOMException("Stopped", "AbortError");
        throw Error("Generation failed");
      }
      if (buffer.length > 32768) throw Error("Invalid stream");
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
let conversation: string = crypto.randomUUID();
export function selectConversation(id: string) {
  conversation = id;
}
export function clearRemote() {
  const old = conversation;
  conversation = crypto.randomUUID();
  if (desktop) {
    void clearNative(old).catch(() => {});
    return;
  }
  void fetch("/api/chat/clear", {
    method: "POST",
    headers,
    body: JSON.stringify({ conversation: old }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}
export const stream: Provider = async function* (turns, signal, onTool) {
  const context: Exchange[] = [];
  let remaining = budget;
  for (const { prompt, answer } of turns.filter((t) => !t.tool).reverse()) {
    remaining -= prompt.length + answer.length;
    if (remaining < 0) break;
    context.unshift({ prompt, answer });
  }
  if (desktop) {
    yield* decode(
      nativeStream(
        { conversation, provider: "demo", context },
        AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      ),
    );
    return;
  }
  const res = await fetch("/api/chat/stream", {
    method: "POST",
    headers,
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    body: JSON.stringify({ conversation, provider: "demo", context }),
  });
  if (!res.ok || !res.body) throw Error("Unavailable");
  if (res.headers.get("x-jarvis-route") === "tool") onTool?.();
  yield* decode(res.body);
};
