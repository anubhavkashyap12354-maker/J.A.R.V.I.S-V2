import { useEffect, useRef, useState } from "react";
import { historyLimit, limit, type Provider, type Turn } from "./types";

export function useChat(provider: Provider) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const active = useRef<AbortController | null>(null);
  const next = useRef(0);
  useEffect(() => () => active.current?.abort(), []);
  const phase = turns.at(-1)?.phase ?? "idle";
  const busy = phase === "processing" || phase === "streaming";

  function update(id: number, patch: Partial<Turn>) {
    setTurns((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }
  async function generate(context: Turn[]) {
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const id = context.at(-1)!.id;
    setTurns(context);
    let answer = "";
    try {
      for await (const chunk of provider(context, signal, () => {
        if (!signal.aborted) update(id, { executing: true });
      })) {
        if (signal.aborted) return;
        if (typeof chunk !== "string") {
          update(id, { tool: chunk, answer: chunk.text, phase: "streaming" });
          continue;
        }
        answer += chunk;
        update(id, { answer, phase: "streaming" });
      }
      if (!signal.aborted) update(id, { phase: "idle" });
    } catch (e) {
      if (!signal.aborted)
        update(id, {
          phase:
            e instanceof DOMException && e.name === "AbortError"
              ? "cancelled"
              : "error",
        });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  function submit(text: string) {
    if (active.current || busy || !text.trim() || text.length > limit)
      return false;

    void generate([
      ...turns.slice(1 - historyLimit),
      {
        id: ++next.current,
        prompt: text.trim(),
        answer: "",
        phase: "processing",
      },
    ]);
    return true;
  }
  function stop() {
    active.current?.abort();
    active.current = null;
    if (busy) update(turns.at(-1)!.id, { phase: "cancelled" });
  }
  function clear() {
    stop();
    setTurns([]);
  }
  function load(list: Turn[]) {
    stop();
    setTurns(list.map((t) => ({ ...t, id: ++next.current })));
  }
  return { turns, phase, busy, submit, stop, clear, load };
}
