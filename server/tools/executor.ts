import { randomUUID } from "node:crypto";
import type { ToolResult } from "../../shared/protocol.ts";
import type { Command } from "./router.ts";

type Permission = "read" | "write" | "confirm";
const policy = new Map<string, Permission>();
for (const id of [
  "calc",
  "date",
  "time",
  "system",
  "task.list",
  "note.list",
  "note.get",
  "note.search",
  "help",
  "memory.list",
  "memory.get",
  "recall",
])
  policy.set(id, "read");
for (const id of [
  "remember",
  "memory.edit",
  "memory.label",
  "task.edit",
  "note.edit",
  "task.add",
  "task.complete",
  "task.reopen",
  "note.add",
])
  policy.set(id, "write");
for (const id of [
  "memory.delete",
  "conversation.delete",
  "history.clear",
  "archive.clear",
  "task.clear",
  "task.delete",
  "note.delete",
])
  policy.set(id, "confirm");
type Output = Omit<ToolResult, "id" | "challenge">;
type Definition = {
  id: string;
  description: string;
  permission: Permission;
  valid: (arg: string) => boolean;
  run: (arg: string) => Output;
  preview?: (arg: string) => string | undefined;
  error: string;
};
type Pending = {
  request: Command;
  challenge: string;
  expires: number;
  version: number;
};
export class Executor {
  private tools = new Map<string, Definition>();
  private pending = new Map<string, Pending>();
  private version = 0;
  register(tool: Definition) {
    if (
      this.tools.has(tool.id) ||
      policy.get(tool.id) !== tool.permission ||
      !policy.has(tool.id)
    )
      throw Error("Registration denied");
    this.tools.set(tool.id, Object.freeze({ ...tool }));
    return this;
  }
  reset(session: string) {
    this.pending.delete(session);
  }
  execute(session: string, request: Command, signal: AbortSignal): ToolResult {
    signal.throwIfAborted();
    const previous = this.pending.get(session);
    this.reset(session);
    let confirmed = false;
    if (request.id === "cancel")
      return { id: "cancel", text: "No action taken." };
    if (request.id === "confirm") {
      if (
        !previous ||
        previous.challenge !== request.arg ||
        previous.version !== this.version ||
        Date.now() >= previous.expires
      )
        return {
          id: "confirm",
          error: true,
          text: "Confirmation invalid or expired. Request the action again.",
        };
      request = previous.request;
      confirmed = true;
    }
    const { id, arg } = request;
    const tool = this.tools.get(id);
    if (!tool || policy.get(id) !== tool.permission)
      return {
        id: "help",
        error: true,
        text: "Unsupported or ambiguous command. Use /help for available commands.",
      };
    try {
      if (typeof arg !== "string" || !tool.valid(arg))
        return { id, error: true, text: tool.description };
      if (tool.permission === "confirm" && !confirmed) {
        const preview = tool.preview?.(arg);
        if (!preview)
          return {
            id,
            error: true,
            text: "Nothing to delete. Check the list and ID.",
          };
        if (this.pending.size >= 32)
          this.pending.delete(this.pending.keys().next().value!);
        const challenge = randomUUID();
        this.pending.set(session, {
          request: { id, arg },
          challenge,
          version: this.version,
          expires: Date.now() + 60000,
        });
        return { id, text: preview, challenge };
      }
      signal.throwIfAborted();
      const result = tool.run(arg);
      if (tool.permission !== "read" && !result.error) this.version++;
      const size =
        result.text.length +
        (result.items ?? []).reduce((n, item) => n + item.text.length, 0) +
        (result.metrics ?? []).reduce(
          (n, [key, value]) => n + key.length + value.length,
          0,
        );
      if (size > 4000) throw Error();
      return { id, ...result };
    } catch {
      return { id, error: true, text: tool.error };
    }
  }
}
