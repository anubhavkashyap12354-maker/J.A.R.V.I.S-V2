export const limit = 4000,
  historyLimit = 10,
  budget = 24000,
  bodyLimit = 256 * 1024;
export type Exchange = { prompt: string; answer: string };
export type Chat = {
  conversation: string;
  provider: string;
  context: Exchange[];
};
export type Usage = { inputTokens: number; outputTokens: number };
export type Event =
  | { type: "started" | "cancelled" }
  | { type: "tool"; result: ToolResult }
  | { type: "fragment"; text: string }
  | { type: "completed"; usage?: Usage }
  | { type: "failed"; code: string };
export type Item = { id: number; text: string; done?: boolean };
export type ToolResult = {
  id: string;
  text: string;
  error?: boolean;
  challenge?: string;
  items?: Item[];
  metrics?: [string, string][];
};
