import { defaults, validOptions } from "../shared/voice.ts";
import { safe } from "./store.ts";
import type { Store } from "./store.ts";
import type { Orchestrator } from "./orchestrator.ts";
import { BadRequest, identifier } from "./validation.ts";
import { route } from "./tools/router.ts";
export function archive(
  s: Store,
  service: Orchestrator,
  body: unknown,
  signal: AbortSignal,
) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new BadRequest();
  const {
    action,
    page = 1,
    q = "",
    id,
    value,
  } = body as Record<string, unknown>;
  if (
    typeof page !== "number" ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    typeof q !== "string" ||
    q.length > 120
  )
    throw new BadRequest();
  switch (action) {
    case "voice": {
      if (value !== undefined) {
        if (!validOptions(value) || (value.voice && !safe(value.voice, 128)))
          throw new BadRequest();
        s.run(
          "INSERT INTO preferences(name,value) VALUES('voice',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated=CURRENT_TIMESTAMP",
          JSON.stringify(value),
        );
      }
      const saved = s.one(
        "SELECT value FROM preferences WHERE name='voice'",
      )?.value;
      const parsed = saved ? JSON.parse(String(saved)) : defaults;
      return validOptions(parsed) ? parsed : defaults;
    }
    case "messages":
      return s.messages(identifier(id), page);
    case "backup":
    case "export":
      return { path: s.save(action) };
    case "history":
      if (typeof value !== "boolean") throw new BadRequest();
      s.history = value;
      return { history: s.history };
    case "command": {
      if (
        typeof value !== "string" ||
        value.length > 1500 ||
        !value.startsWith("/")
      )
        throw new BadRequest();
      const command = route(value);
      if (
        !command ||
        !/^(remember|memory\.(edit|label|delete)|task\.(edit|add|complete|reopen|delete)|note\.(add|edit|delete)|conversation\.delete|archive\.clear|history\.clear|confirm|cancel)$/.test(
          command.id,
        )
      )
        throw new BadRequest();
      return service.tools.execute(
        "archive:" + identifier(id),
        command,
        signal,
      );
    }
    case "memories":
    case "tasks":
    case "notes":
    case "conversations": {
      const rows =
        action === "memories"
          ? s.search(q, page, 10)
          : s.all(
              "SELECT * FROM " +
                action +
                " WHERE instr(lower(" +
                (action === "conversations" ? "title" : "text") +
                "),lower(?))>0 ORDER BY updated DESC,rowid DESC LIMIT 10 OFFSET ?",
              q,
              (page - 1) * 10,
            );
      return {
        rows,
        usage: s.usage(),
        counts: {
          memories: s.count("memories"),
          tasks: s.count("tasks"),
          notes: s.count("notes"),
          conversations: s.count("conversations"),
        },
      };
    }
    default:
      throw new BadRequest();
  }
}
