import type { ToolResult } from "../../shared/protocol";
export type Phase = "idle" | "processing" | "streaming" | "cancelled" | "error";
export type Turn = {
  id: number;
  prompt: string;
  answer: string;
  tool?: ToolResult;
  executing?: boolean;
  phase: Phase;
};
export type Provider = (
  context: readonly Turn[],
  signal: AbortSignal,
  onTool?: () => void,
) => AsyncIterable<string | ToolResult>;
export { limit, historyLimit } from "../../shared/protocol";
