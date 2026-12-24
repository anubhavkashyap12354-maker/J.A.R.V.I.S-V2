import type { Exchange, Usage } from "../shared/protocol.ts";
export interface Provider {
  id: string;
  available: boolean;
  simulated: boolean;
  capabilities: string[];
  generate(
    context: readonly Exchange[],
    signal: AbortSignal,
  ): AsyncIterable<{ text: string; usage?: Usage }>;
}
export class Registry {
  private entries = new Map<string, Provider>();
  register(provider: Provider) {
    if (this.entries.has(provider.id)) throw Error("Duplicate provider");
    this.entries.set(provider.id, provider);
    return this;
  }
  get(id: string) {
    return this.entries.get(id);
  }
  list() {
    return Array.from(
      this.entries.values(),
      ({ id, available, simulated, capabilities }) => ({
        id,
        available,
        simulated,
        capabilities,
      }),
    );
  }
}
