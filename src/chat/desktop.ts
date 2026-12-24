import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type { Event } from "../../shared/protocol";
export const desktop = isTauri();
export const online = () => invoke<boolean>("connected");
export const reconnect = () => invoke("reconnect");
export const hideWindow = () => invoke("hide_to_tray");
export function clearNative(conversation: string) {
  return invoke("request", {
    kind: "clear",
    id: crypto.randomUUID(),
    data: { conversation },
    events: new Channel(),
  });
}
export function nativeStream(data: unknown, signal: AbortSignal) {
  const id = crypto.randomUUID();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const finish = (error?: unknown) => {
        if (closed) return;
        closed = true;
        signal.removeEventListener("abort", abort);
        if (error) controller.error(error);
        else controller.close();
      };
      const abort = () => {
        finish(signal.reason);
        void invoke("request", {
          kind: "cancel",
          id,
          data: null,
          events: new Channel(),
        }).catch(() => {});
      };
      const events = new Channel<Event>((event) => {
        if (closed) return;
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        if (["completed", "cancelled", "failed"].includes(event.type)) finish();
      });
      signal.throwIfAborted();
      signal.addEventListener("abort", abort, { once: true });
      void invoke("request", { kind: "stream", id, data, events }).catch(() =>
        finish(Error("Desktop backend offline")),
      );
    },
  });
}
