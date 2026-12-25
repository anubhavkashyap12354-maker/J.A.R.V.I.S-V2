import { safe, type Store } from "../store.ts";
import type { Executor } from "./executor.ts";
export function registerArchive(tools: Executor, s: Store) {
  const error =
    "Unable to save. Check the ID, duplicates, sensitive text and storage limits.";
  const numeric = (v: string) => /^[1-9]\d{0,14}$/.test(v);
  const missing = { text: "No matching record.", error: true };
  tools.register({
    id: "remember",
    permission: "write",
    valid: (v) => safe(v),
    description:
      "Use /remember TEXT (1–1000 characters). Never enter credentials.",
    error,
    run: (v) => {
      const old = s.one(
        "SELECT id FROM memories WHERE normalized=?",
        s.normalize(v),
      );
      if (old) return { text: "Already saved as memory #" + old.id + "." };
      return { text: "Memory #" + s.add("memories", v) + " saved locally." };
    },
  });
  for (const search of [true, false])
    tools.register({
      id: search ? "recall" : "memory.list",
      permission: "read",
      error,
      valid: (v) => (search ? safe(v, 120) : !v || /^[1-9]\d{0,4}$/.test(v)),
      description: search ? "Use /recall WORD" : "Use /memories [PAGE]",
      run: (v) => {
        const page = search ? 1 : Number(v || 1);
        const rows = s.search(search ? v : "", page);
        return {
          text: rows.length
            ? search
              ? "Matching memories"
              : "Memories · page " + page
            : "No matching memories.",
          items: rows.map((r) => ({
            id: Number(r.id),
            text: String(r.text).slice(0, 220),
          })),
        };
      },
    });
  tools.register({
    id: "memory.get",
    permission: "read",
    valid: numeric,
    error,
    description: "Use /memory get ID",
    run: (v) => {
      const row = s.one("SELECT text FROM memories WHERE id=?", v);
      return row ? { text: String(row.text) } : missing;
    },
  });
  for (const k of ["task", "note", "memory"] as const) {
    tools.register({
      id: k + ".edit",
      permission: "write",
      valid: (v) => /^[1-9]\d{0,14} [\s\S]+$/.test(v),
      description: "Use /" + k + " edit ID TEXT",
      error,
      run: (v) =>
        s.edit(
          k === "memory" ? "memories" : k === "task" ? "tasks" : "notes",
          Number(v.split(" ")[0]),
          v.slice(v.indexOf(" ") + 1).trim(),
        )
          ? { text: "Updated " + k + "." }
          : missing,
    });
  }
  tools.register({
    id: "memory.label",
    permission: "write",
    valid: (v) =>
      /^[1-9]\d{0,14} [^|\n]{0,40}\|[^|\n]{0,100}$/.test(v) && safe(v),
    description: "Use /memory label ID CATEGORY|TAGS",
    error,
    run: (v) => {
      const [category, tags] = v.slice(v.indexOf(" ") + 1).split("|");
      return s.run(
        "UPDATE memories SET category=?,tags=?,updated=CURRENT_TIMESTAMP WHERE id=?",
        category.trim(),
        tags.trim(),
        v.split(" ")[0],
      ).changes
        ? { text: "Labels updated." }
        : missing;
    },
  });
  for (const table of ["memories", "conversations"] as const) {
    const conversation = table === "conversations";
    tools.register({
      id: conversation ? "conversation.delete" : "memory.delete",
      permission: "confirm",
      valid: conversation ? (v) => /^[-\w]{1,64}$/.test(v) : numeric,
      error,
      description: "Specify a valid record ID.",
      preview: (v) => {
        const row = s.one(
          "SELECT " +
            (conversation ? "title" : "text") +
            " AS label FROM " +
            table +
            " WHERE id=?",
          v,
        );
        return row
          ? "Delete " +
              (conversation ? "conversation" : "memory") +
              " “" +
              String(row.label).slice(0, 80) +
              "”?"
          : undefined;
      },
      run: (v) =>
        s.run("DELETE FROM " + table + " WHERE id=?", v).changes
          ? { text: "Deleted." }
          : missing,
    });
  }
  for (const all of [false, true])
    tools.register({
      id: all ? "archive.clear" : "history.clear",
      permission: "confirm",
      valid: (v) => !v,
      error,
      description: "No arguments expected.",
      preview: () =>
        all
          ? "Erase memories, tasks, notes, history and preferences? Backups and exports will remain."
          : "Delete all saved conversations and messages?",
      run: () => {
        if (all) s.clear();
        else s.run("DELETE FROM conversations");
        return { text: "Cleared." };
      },
    });
}
