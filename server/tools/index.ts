import { Executor } from "./executor.ts";
import { system, clock } from "./readings.ts";
import { calculate } from "./calculator.ts";
import { Store, safe } from "../store.ts";
import { registerArchive } from "./memory.ts";

const empty = (arg: string) => !arg;
const numeric = (arg: string) => /^[1-9]\d{0,14}$/.test(arg);
const text = (max: number) => (arg: string) =>
  !!arg.trim() &&
  arg.length <= max &&
  Array.from(arg).every(
    (c) =>
      c === "\n" ||
      c === "\t" ||
      (c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127),
  );
const error = "Unable to complete this operation.";
const missing = { text: "No matching ID. Check the list.", error: true };
export function createTools(store = new Store()) {
  const tools = new Executor();
  tools.register({
    id: "calc",
    permission: "read",
    description:
      "Enter an expression after /calc, for example /calc (8 + 2) * 5.",
    valid: text(160),
    error:
      "Invalid calculation. Check the operators, size and division by zero.",
    run: (arg) => ({
      text: String(calculate(arg.replace(/%\s+of\s+/i, "% * "))),
    }),
  });
  for (const id of ["date", "time"])
    tools.register({
      id,
      permission: "read",
      description: "Use /time, /date or /date +7 days (up to 9999 days).",
      valid: (arg) =>
        !arg || (id === "date" && /^[+-]?\d{1,4}(?:\s+days?)?$/i.test(arg)),
      run: (arg) => ({ text: clock(arg) }),
      error,
    });
  tools.register({
    id: "system",
    permission: "read",
    description: "Use /system without arguments.",
    valid: empty,
    run: () => ({ text: "System snapshot", metrics: system() }),
    error,
  });
  tools.register({
    id: "help",
    permission: "read",
    description: "Use /help without arguments.",
    valid: empty,
    error,
    run: () => ({
      text: [
        "Calculate · /calc (12 + 8) * 5 or /calc 15% of 200",
        "Clock · /time, /date, /date +7 days",
        "System · /system",
        "Tasks · /tasks, /task add TITLE, /task complete ID, /task reopen ID, /task delete ID, /task clear",
        "Notes · /notes, /note add TEXT, /note get ID, /note search WORD, /note delete ID",
        "Memory · /remember TEXT, /recall WORD, /memories PAGE, /memory get ID, /memory edit ID TEXT, /forget ID",
        "Saved locally. Use Memory Archive for management. Conversation is simulated.",
      ].join("\n"),
    }),
  });
  for (const kind of ["task", "note"]) {
    const task = kind === "task";
    const table = task ? "tasks" : "notes";
    const records = {
      get size() {
        return store.count(table);
      },
      get(id: number) {
        return store.one("SELECT text FROM " + table + " WHERE id=?", id) as
          { text: string } | undefined;
      },
      values() {
        return store
          .all("SELECT * FROM " + table + " ORDER BY id")
          .map((row) => ({
            id: Number(row.id),
            text: String(row.text),
            ...(task ? { done: !!row.done } : {}),
          }));
      },
      delete(id: number) {
        return store.run("DELETE FROM " + table + " WHERE id=?", id).changes;
      },
      clear() {
        store.run("DELETE FROM " + table);
      },
    };
    const max = task ? 120 : 1000;
    const listing = (query = "") => {
      const items = Array.from(records.values())
        .filter((item) => item.text.toLowerCase().includes(query.toLowerCase()))
        .map((item) => ({
          ...item,
          text:
            item.text.length > 120 ? item.text.slice(0, 119) + "…" : item.text,
        }));
      return {
        text: items.length
          ? (task ? "Tasks" : "Notes") + " · " + items.length
          : query
            ? "No matching notes."
            : "No " + kind + "s yet.",
        items,
      };
    };
    tools.register({
      id: kind + ".add",
      permission: "write",
      description:
        "Use /" +
        kind +
        " add followed by " +
        (task ? "a single-line title" : "note text") +
        " (1–" +
        max +
        " characters).",
      valid: (arg) =>
        text(max)(arg) && safe(arg, max) && (!task || !arg.includes("\n")),
      error,
      run: (arg) => {
        if (records.size >= store.items)
          return {
            text:
              "Limit reached. Remove an existing " +
              kind +
              " first (" +
              store.items +
              " maximum).",
            error: true,
          };
        const id = store.add(table, arg.trim());
        return {
          ...listing(),
          text: (task ? "Task" : "Note") + " #" + id + " added.",
        };
      },
    });
    tools.register({
      id: kind + ".list",
      permission: "read",
      description: "Use /" + kind + "s without arguments.",
      valid: empty,
      run: () => listing(),
      error,
    });
    tools.register({
      id: kind + ".delete",
      permission: "confirm",
      description: "Specify one numeric ID after /" + kind + " delete.",
      valid: numeric,
      error,
      preview: (arg) => {
        const item = records.get(Number(arg));
        return item
          ? "Delete " +
              kind +
              " #" +
              arg +
              " “" +
              item.text.slice(0, 100) +
              "”?"
          : undefined;
      },
      run: (arg) =>
        records.delete(Number(arg))
          ? {
              ...listing(),
              text: (task ? "Task" : "Note") + " #" + arg + " deleted.",
            }
          : missing,
    });
    if (task) {
      for (const verb of ["complete", "reopen"])
        tools.register({
          id: "task." + verb,
          permission: "write",
          description: "Specify a numeric task ID after /task " + verb + ".",
          valid: numeric,
          error,
          run: (arg) => {
            const item = records.get(Number(arg));
            if (!item) return missing;
            store.run(
              "UPDATE tasks SET done=?,updated=CURRENT_TIMESTAMP WHERE id=?",
              Number(verb === "complete"),
              Number(arg),
            );
            return listing();
          },
        });
      tools.register({
        id: "task.clear",
        permission: "confirm",
        description: "Use /task clear without arguments.",
        valid: empty,
        error,
        preview: () =>
          records.size ? "Clear all " + records.size + " tasks?" : undefined,
        run: () => {
          records.clear();
          return listing();
        },
      });
    } else {
      tools.register({
        id: "note.get",
        permission: "read",
        description: "Specify a numeric ID after /note get.",
        valid: numeric,
        error,
        run: (arg) => {
          const item = records.get(Number(arg));
          return item ? { text: item.text } : missing;
        },
      });
      tools.register({
        id: "note.search",
        permission: "read",
        description:
          "Enter a search term after /note search (1–120 characters).",
        valid: text(120),
        error,
        run: listing,
      });
    }
  }
  registerArchive(tools, store);
  return tools;
}
