import type { ToolResult } from "../../shared/protocol";
export function ToolPanel({
  result: r,
  active,
  command,
}: {
  result: ToolResult;
  active: boolean;
  command: (value: string) => void;
}) {
  const kind = ["remember", "recall"].includes(r.id)
    ? "memory"
    : r.id.split(".")[0];
  const task = kind === "task";
  const label =
    (
      {
        memory: "Memory Archive",
        calc: "Calculator",
        system: "System",
        date: "Calendar",
        time: "Clock",
        task: "Tasks",
        note: "Notes",
        help: "Commands",
      } as Record<string, string>
    )[kind] ?? "Confirmation";
  return (
    <section className="tool">
      <small>LOCAL TOOL · {label.toUpperCase()}</small>
      <p className={r.error ? "warning" : kind === "calc" ? "number" : ""}>
        {r.text}
      </p>
      {r.metrics && (
        <dl>
          {r.metrics.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.items?.map((item) => (
        <div key={item.id} className="record">
          <span>#{item.id}</span>
          <span className={item.done ? "finished" : ""}>
            {task && (item.done ? "✓ " : "○ ")}
            {item.text}
          </span>
          {active && (
            <>
              <button
                onClick={() =>
                  command(
                    "/" +
                      kind +
                      " " +
                      (task ? (item.done ? "reopen" : "complete") : "get") +
                      " " +
                      item.id,
                  )
                }
              >
                {task ? (item.done ? "Reopen" : "Complete") : "Read"}
              </button>
              <button
                onClick={() => command("/" + kind + " delete " + item.id)}
              >
                Delete
              </button>
            </>
          )}
        </div>
      ))}
      {r.challenge && active && (
        <div className="actions">
          <button onClick={() => command("/confirm " + r.challenge)}>
            Confirm
          </button>
          <button onClick={() => command("/cancel")}>Cancel</button>
        </div>
      )}
      {kind !== "memory" && r.items && active && (
        <div className="actions">
          <button onClick={() => command("/" + kind + " add ")}>
            Add {kind}
          </button>
          {task ? (
            r.items.length > 0 && (
              <button onClick={() => command("/task clear")}>
                Clear tasks
              </button>
            )
          ) : (
            <button onClick={() => command("/note search ")}>
              Search notes
            </button>
          )}
        </div>
      )}
    </section>
  );
}
