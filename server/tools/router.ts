export type Command = { id: string; arg: string };
export function route(text: string): Command | null {
  const s = text.trim();
  const cmd = (id: string, arg = "") => ({ id, arg });
  if (/^\/error$/i.test(s)) return null;
  const slash = /^\/(\w+)(?:\s+([\s\S]*))?$/.exec(s);
  if (slash) {
    const name = slash[1].toLowerCase(),
      arg = (slash[2] ?? "").trim();
    if (name === "forget") return cmd("memory.delete", arg);
    if (name === "memories") return cmd("memory.list", arg);
    if (name === "remember" || name === "recall") return cmd(name, arg);
    if (
      ["memory", "conversation", "history", "archive", "task", "note"].includes(
        name,
      )
    ) {
      const [, verb = "", rest = ""] = /^(\S*)(?:\s+([\s\S]*))?$/.exec(arg)!;
      return cmd(
        name +
          "." +
          ((
            {
              remove: "delete",
              done: "complete",
              incomplete: "reopen",
            } as Record<string, string>
          )[verb.toLowerCase()] ||
            verb.toLowerCase() ||
            "list"),
        rest,
      );
    }
    if (name === "tasks" || name === "notes")
      return cmd(name.slice(0, -1) + ".list", arg);
    if (
      ["calc", "date", "time", "system", "help", "confirm", "cancel"].includes(
        name,
      )
    )
      return cmd(name, arg);
    return cmd("unsupported");
  }
  if (s.startsWith("/")) return cmd("unsupported");
  if (
    /^(?:what(?:'s| is) (?:the )?(?:current )?(?:time|date|day|time zone)|what time is it|what is today\x27s date|what day of the week is it|what is my time zone|time zone|what day is (?:it|today)|today’s date|today\x27s date|time|date|timezone)\??$/i.test(
      s,
    )
  )
    return cmd("date");
  const future =
    /^(?:what (?:date|day) (?:is|will it be) )?in (\d{1,4}) days?\??$/i.exec(s);
  if (future) return cmd("date", future[1]);
  const offset =
    /^(?:what (?:date|day) (?:is|will it be) )?(?:in )?(\d{1,4}) days? (ago|from now|from today)\??$/i.exec(
      s,
    );
  if (offset)
    return cmd(
      "date",
      (offset[2].toLowerCase() === "ago" ? "-" : "+") + offset[1],
    );
  if (
    /^(?:show (?:my )?)?(?:system (?:status|info|information|stats)|memory usage|cpu usage|system uptime)\??$/i.test(
      s,
    )
  )
    return cmd("system");
  const math = /^(?:calculate|compute|what is|what's)\s+(.+?)\??$/i.exec(s);
  const expression = math?.[1] ?? s;
  if (/^(?:calculate|compute)$/i.test(s)) return cmd("calc");
  if (
    (math && /^(calculate|compute) /i.test(s)) ||
    (/^[\d.\s()+*/^%×÷-]+(?:\s+of\s+[\d.]+)?$/i.test(expression) &&
      /\d/.test(expression) &&
      (math || /[+*/^%×÷-]/.test(expression)))
  )
    return cmd("calc", expression.replace(/%\s+of\s+/i, "% * "));
  const list = /^(?:(?:list|show)(?: my)? )?(tasks|notes)\??$/i.exec(s);
  if (list) return cmd(list[1].toLowerCase().slice(0, -1) + ".list");
  const create =
    /^(?:add|create|save) (?:a )?(task|note)(?: *: *| +)?(.*)$/i.exec(s);
  if (create && /^(add|create|save) (a )?(task|note)(?:[: ]|$)/i.test(s)) {
    if (
      /\b(?:or|and then|then delete|and (?:delete|create|add|remove|clear|complete|save))\b/i.test(
        create[2],
      ) ||
      /[?;]/.test(s)
    )
      return cmd("unsupported");
    return cmd(create[1].toLowerCase() + ".add", create[2].trim());
  }
  const action =
    /^(complete|reopen|remove|delete|show|get) (task|note)(?: #?(\d+))?$/i.exec(
      s,
    );
  if (action) {
    const verb = action[1].toLowerCase();
    return cmd(
      action[2].toLowerCase() +
        "." +
        (verb === "remove" ? "delete" : verb === "show" ? "get" : verb),
      action[3] ?? "",
    );
  }
  const mark = /^mark task #?(\d+) (?:as )?(complete|incomplete)$/i.exec(s);
  if (mark)
    return cmd(
      mark[2].toLowerCase() === "complete" ? "task.complete" : "task.reopen",
      mark[1],
    );
  if (/^clear (?:all |my )?tasks$/i.test(s)) return cmd("task.clear");
  const search = /^search notes(?: for)?(?: (.+))?$/i.exec(s);
  if (search) return cmd("note.search", search[1]);
  if (
    /^(?:delete|clear|remove|complete|mark|add|create|save|reopen|show|list)\b.*\b(?:tasks?|notes?)\b/i.test(
      s,
    )
  )
    return cmd("unsupported");
  return null;
}
