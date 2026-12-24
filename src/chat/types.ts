import type { ToolResult } from "../../shared/protocol";
export type Phase = "idle" | "processing" | "streaming" | "cancelled" | "error";
export type Turn = {
  id: number;
  prompt: string;
  answer: string;
  tool?: ToolResult;
  phase: Phase;
};
export type Provider = (
  context: readonly Turn[],
  signal: AbortSignal,
) => AsyncIterable<string | ToolResult>;
export { limit, historyLimit } from "../../shared/protocol";
