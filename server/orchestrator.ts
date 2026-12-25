import { Store } from "./store.ts";
import { createTools } from "./tools/index.ts";
import { route } from "./tools/router.ts";
import type { Chat, Event, Usage } from "../shared/protocol.ts";
import type { Registry } from "./providers.ts";
import { deadline, maxActive } from "./config.ts";

export class Orchestrator {
  readonly tools: ReturnType<typeof createTools>;
  private store: Store;
  private active = new Map<string, AbortController>();
  private registry: Registry;
  private timeout: number;
  constructor(registry: Registry, timeout = deadline, store = new Store()) {
    this.store = store;
    this.tools = createTools(store);
    this.registry = registry;
    this.timeout = timeout;
  }
  cancel(id: string) {
    this.tools.reset(id);
    this.active.get(id)?.abort();
  }
  get size() {
    return this.active.size;
  }
  async *run(
    { conversation, provider, context }: Chat,
    disconnect: AbortSignal,
  ): AsyncGenerator<Event> {
    const adapter = this.registry.get(provider);
    if (!adapter?.available) {
      yield { type: "failed", code: "unavailable" };
      return;
    }
    if (this.active.has(conversation) || this.size >= maxActive) {
      yield { type: "failed", code: "busy" };
      return;
    }
    const control = new AbortController();
    const signal = AbortSignal.any([disconnect, control.signal]);
    this.active.set(conversation, control);
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      control.abort();
    }, this.timeout);
    let saved: number | bigint | undefined,
      answer = "",
      finished = false;
    let terminal: Event = { type: "completed" };
    let iterator: AsyncIterator<{ text: string; usage?: Usage }> | undefined;
    try {
      signal.throwIfAborted();
      yield { type: "started" };
      const interrupted = new Promise<null>((resolve) =>
        signal.addEventListener("abort", () => resolve(null), { once: true }),
      );
      signal.throwIfAborted();
      const command = route(context.at(-1)!.prompt);
      if (command) {
        const result = this.tools.execute(conversation, command, signal);
        yield { type: "tool", result };
        signal.throwIfAborted();
      } else {
        this.tools.reset(conversation);
        saved = this.store.begin(conversation, context.at(-1)!.prompt);
        iterator = adapter.generate(context, signal)[Symbol.asyncIterator]();
        let length = 0,
          count = 0;
        while (true) {
          const result = await Promise.race([iterator.next(), interrupted]);
          signal.throwIfAborted();
          if (!result || result.done) break;
          const { text, usage } = result.value;
          length += text.length;
          if (length > 4000 || ++count > 1024) throw Error("Output limit");
          if (usage) terminal = { type: "completed", usage };
          answer += text;
          yield { type: "fragment", text };
        }
      }
      finished = true;
    } catch {
      terminal = expired
        ? { type: "failed", code: "timeout" }
        : signal.aborted
          ? { type: "cancelled" }
          : { type: "failed", code: "generation" };
    } finally {
      clearTimeout(timer);
      if (saved !== undefined)
        try {
          this.store.finish(
            saved,
            answer,
            finished
              ? "completed"
              : terminal.type === "failed"
                ? "failed"
                : "cancelled",
          );
        } catch {
          terminal = { type: "failed", code: "storage" };
        }
      this.active.delete(conversation);
      control.abort();
      void iterator?.return?.().catch(() => {});
    }
    yield terminal;
  }
}
