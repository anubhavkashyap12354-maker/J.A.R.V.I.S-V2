import { useEffect, useRef, useState } from "react";
import {
  Database,
  Search,
  X,
  Plus,
  Trash2,
  Pencil,
  Tags,
  Download,
  HardDrive,
  MessagesSquare,
  Notebook,
  CheckSquare,
  Bookmark,
} from "lucide-react";
import type { ToolResult } from "../../shared/protocol";
import type { Turn } from "../chat/types";
import "./archive.css";
const tabs = {
  memories: Bookmark,
  tasks: CheckSquare,
  notes: Notebook,
  conversations: MessagesSquare,
};
type Tab = keyof typeof tabs;
type Row = {
  id: string | number;
  text: string;
  title: string;
  category: string;
  tags: string;
  done: number;
  updated: string;
};
type Data = {
  rows: Row[];
  counts: Record<Tab, number>;
  usage: {
    bytes: number;
    backup: number;
    json: number;
    mib: number;
    history: boolean;
    fts: boolean;
    limit: number;
    items: number;
  };
};
type Message = { id: number; text: string; status: string; role: string };
async function request<T>(body: object): Promise<T> {
  const res = await fetch("/api/archive", {
    method: "POST",
    headers: { "X-Jarvis": "local", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error();
  return res.json();
}
function size(n: number) {
  return n > 1048576
    ? (n / 1048576).toFixed(1) + " MiB"
    : Math.ceil(n / 1024) + " KiB";
}
export function Archive({
  close,
  reset,
  load,
}: {
  close: () => void;
  reset: () => void;
  load: (id: string, list: Turn[]) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [session] = useState(() => crypto.randomUUID());
  const [tab, select] = useState<Tab>("memories");
  const [data, set] = useState<Data>();
  const [q, query] = useState("");
  const [page, go] = useState(1);
  const [revision, refresh] = useState(0);
  const [notice, tell] = useState("");
  const [challenge, ask] = useState<ToolResult>();
  const [editor, edit] = useState<{
    prefix: string;
    value: string;
    label: string;
  }>();
  const [thread, show] = useState<{
    id: string;
    page: number;
    list: Message[];
  }>();
  const [busy, wait] = useState(false);
  const failure =
    "Archive unavailable. Check the connection and storage limits.";
  const usage = data?.usage;
  const kind = tab === "memories" ? "memory" : tab.slice(0, -1);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      request<Data>({ action: tab, q, page })
        .then((result) => {
          if (live) {
            if (!result.rows.length && page > 1) go(page - 1);
            else set(result);
          }
        })
        .catch(() => {
          if (live) tell(failure);
        });
    }, 100);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [tab, q, page, revision]);
  async function perform(action: string, value?: string | boolean) {
    wait(true);
    tell("");
    try {
      if (action === "command") {
        const r = await request<ToolResult>({ action, id: session, value });
        ask(r.challenge ? r : undefined);
        if (r.challenge) return;
        if (!r.error) {
          edit(undefined);
          if (
            challenge &&
            value !== "/cancel" &&
            ["conversation.delete", "history.clear", "archive.clear"].includes(
              r.id,
            )
          ) {
            reset();
            show(undefined);
          }
        }
        tell(r.text);
      } else {
        const result = await request<{ path?: string }>({ action, value });
        tell(
          result.path ? "Saved " + result.path : "History preference saved.",
        );
      }
      refresh((v) => v + 1);
    } catch {
      tell(failure);
      refresh((v) => v + 1);
    } finally {
      wait(false);
    }
  }
  const command = (v: string) => void perform("command", v);
  async function read(id: string, p: number, resume = false) {
    try {
      const list = await request<Message[]>({
        action: "messages",
        id,
        page: p,
      });
      if (!list.length) {
        tell("No earlier messages.");
        return;
      }
      if (!resume) {
        show({ id, page: p, list });
        return;
      }
      const turns: Turn[] = [];
      for (let i = 0; i < list.length; i += 2) {
        const a = list[i + 1];
        turns.push({
          id: i,
          prompt: list[i].text,
          answer: a?.text ?? "",
          phase:
            a?.status === "completed"
              ? "idle"
              : a?.status === "failed"
                ? "error"
                : "cancelled",
        });
      }
      load(id, turns);
    } catch {
      tell(failure);
    }
  }
  function switchTab(t: Tab) {
    select(t);
    set(undefined);
    query("");
    go(1);
    edit(undefined);
    show(undefined);
    tell("");
  }
  return (
    <dialog
      ref={ref}
      className="archive"
      aria-label="Memory Archive"
      onCancel={close}
    >
      <div className="arc-top">
        <Database />
        <h2>Memory Archive</h2>
        <span>LOCAL STORAGE</span>
        <button aria-label="Close archive" onClick={close}>
          <X />
        </button>
      </div>
      <div className="arc-layout">
        <fieldset disabled={busy || !!challenge}>
          <div className="arc-tabs">
            {(Object.keys(tabs) as Tab[]).map((t) => {
              const Icon = tabs[t];
              return (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => switchTab(t)}
                >
                  <Icon />
                  {t}
                  <small>{data?.counts[t]}</small>
                </button>
              );
            })}
          </div>
          {usage && (
            <div className="arc-storage">
              <strong>Device storage</strong>
              <progress value={usage.bytes} max={usage.mib * 1048576} />
              <p>
                {size(usage.bytes)} of {usage.mib} MiB database
              </p>
              <p>
                Backup {size(usage.backup)} · JSON {size(usage.json)}
              </p>
              <label>
                Save simulated chats
                <input
                  type="checkbox"
                  checked={usage.history}
                  onChange={(e) => {
                    const on = e.target.checked;
                    set(
                      (d) => d && { ...d, usage: { ...d.usage, history: on } },
                    );
                    void perform("history", on);
                  }}
                />
              </label>
              <button onClick={() => void perform("backup")}>
                <HardDrive />
                Create backup
              </button>
              <button onClick={() => void perform("export")}>
                <Download />
                Export JSON
              </button>
              <button
                className="danger"
                onClick={() => command("/history clear")}
              >
                Clear history
              </button>
              <button
                className="danger"
                onClick={() => command("/archive clear")}
              >
                Clear stored data
              </button>
            </div>
          )}
        </fieldset>
        <div className="arc-body">
          <fieldset disabled={busy || !!challenge}>
            {thread ? (
              <>
                <div className="arc-row">
                  <button onClick={() => show(undefined)}>Back</button>
                  <button onClick={() => read(thread.id, thread.page + 1)}>
                    Older
                  </button>
                  <button
                    disabled={thread.page === 1}
                    onClick={() => read(thread.id, thread.page - 1)}
                  >
                    Newer
                  </button>
                  <button
                    className="primary"
                    onClick={() => read(thread.id, 1, true)}
                  >
                    Resume chat
                  </button>
                </div>
                <div className="arc-list">
                  {thread.list.map((m) => (
                    <article key={m.id}>
                      <small>
                        {m.role === "user" ? "You" : "Simulated reply"} ·{" "}
                        {m.status}
                      </small>
                      <p>{m.text}</p>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="arc-row">
                  <div className="arc-search">
                    <Search />
                    <input
                      type="search"
                      value={q}
                      maxLength={120}
                      placeholder={"Search " + tab}
                      aria-label={"Search " + tab}
                      onChange={(e) => {
                        query(e.target.value);
                        go(1);
                        set(undefined);
                      }}
                    />
                  </div>
                  {tab !== "conversations" && (
                    <button
                      className="primary"
                      onClick={() =>
                        edit({
                          prefix:
                            kind === "memory"
                              ? "/remember "
                              : "/" + kind + " add ",
                          value: "",
                          label: "New " + kind,
                        })
                      }
                    >
                      <Plus />
                      New {kind}
                    </button>
                  )}
                </div>
                {editor ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      command(editor.prefix + editor.value.trim());
                    }}
                  >
                    <h3>{editor.label}</h3>
                    <textarea
                      autoFocus
                      aria-label={editor.label}
                      value={editor.value}
                      maxLength={kind === "task" ? 120 : 1000}
                      onChange={(e) =>
                        edit({ ...editor, value: e.target.value })
                      }
                    />
                    <p>
                      Do not enter passwords, tokens or other sensitive details.
                    </p>
                    <div className="arc-row">
                      <button type="button" onClick={() => edit(undefined)}>
                        Cancel
                      </button>
                      <button
                        className="primary"
                        disabled={!editor.value.trim()}
                      >
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="arc-list">
                    {data?.rows.map((r) => (
                      <article key={r.id}>
                        <div className="arc-row">
                          <small>
                            {tab === "conversations"
                              ? "Simulated chat"
                              : "#" + r.id}
                          </small>
                          {r.category && <b>{r.category}</b>}
                          <small>{r.tags}</small>
                          <time>{r.updated} UTC</time>
                        </div>
                        <p
                          style={{
                            textDecoration: r.done ? "line-through" : undefined,
                          }}
                        >
                          {r.text ?? r.title}
                        </p>
                        <div className="arc-row">
                          {tab === "conversations" ? (
                            <button onClick={() => read(String(r.id), 1)}>
                              View conversation
                            </button>
                          ) : (
                            <>
                              {kind === "task" && (
                                <button
                                  onClick={() =>
                                    command(
                                      "/task " +
                                        (r.done ? "reopen " : "complete ") +
                                        r.id,
                                    )
                                  }
                                >
                                  {r.done ? "Reopen" : "Complete"}
                                </button>
                              )}
                              <button
                                onClick={() =>
                                  edit({
                                    prefix: "/" + kind + " edit " + r.id + " ",
                                    value: r.text,
                                    label: "Edit " + kind,
                                  })
                                }
                              >
                                <Pencil />
                                Edit
                              </button>
                              {kind === "memory" && (
                                <button
                                  onClick={() =>
                                    edit({
                                      prefix: "/memory label " + r.id + " ",
                                      value: r.category + "|" + r.tags,
                                      label: "Category | tags",
                                    })
                                  }
                                >
                                  <Tags />
                                  Labels
                                </button>
                              )}
                            </>
                          )}
                          <button
                            className="danger"
                            onClick={() =>
                              command("/" + kind + " delete " + r.id)
                            }
                          >
                            <Trash2 />
                            Delete
                          </button>
                        </div>
                      </article>
                    ))}
                    {data && !data.rows.length && (
                      <div className="arc-empty">
                        {q
                          ? "No matching records."
                          : tab === "conversations"
                            ? "Enable Save simulated chats to keep future conversations. Tool commands stay out of history."
                            : "No " +
                              tab +
                              " yet. Add your first " +
                              kind +
                              " above."}
                      </div>
                    )}
                  </div>
                )}
                {!editor && (
                  <div className="arc-row arc-pages">
                    <button disabled={page === 1} onClick={() => go(page - 1)}>
                      Previous
                    </button>
                    Page {page}
                    <button
                      disabled={data?.rows.length !== 10}
                      onClick={() => go(page + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </fieldset>
          {challenge ? (
            <div role="alert" className="arc-confirm">
              {challenge.text}
              <div className="arc-row">
                <button disabled={busy} onClick={() => command("/cancel")}>
                  Cancel
                </button>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => command("/confirm " + challenge.challenge)}
                >
                  Confirm
                </button>
              </div>
            </div>
          ) : (
            <div className="arc-info" role="status">
              {notice ||
                "Local files are unencrypted. Backup and export each replace their previous copy."}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
