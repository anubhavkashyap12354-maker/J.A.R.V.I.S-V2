import type { Provider } from "./providers.ts";

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}

export const demo: Provider = {
  id: "demo",
  simulated: true,
  available: true,
  capabilities: ["stream", "cancel"],
  async *generate(context, signal) {
    const prompt = context.at(-1)!.prompt.toLowerCase();
    await wait(450, signal);
    if (prompt === "/error") throw new Error("Simulated failure");
    const reply = prompt.includes("plan")
      ? "Start with one priority for today.\n\n1. Set aside 25 minutes for focused work.\n2. Take a five-minute break.\n3. Review what you finished and choose your next step."
      : prompt.includes("brainstorm")
        ? "Three small projects to explore this weekend:\n\n• A focus timer with a breathing animation\n• A constellation map for your favorite books\n• A daily sketch prompt generator"
        : prompt.includes("capabilities") || prompt.includes("what can you do")
          ? "Use /help for local tools. I can demonstrate streaming replies and cancellation. Try “Plan my day” or “Brainstorm ideas”. Type /error to test recovery. All replies are scripted."
          : "Message received. This is a scripted demo, so I can’t answer arbitrary questions yet. Try “Show capabilities” to explore the available interactions.";
    for (const chunk of reply.match(/\S+\s*/g)!) {
      yield { text: chunk };
      await wait(85, signal);
    }
  },
};
