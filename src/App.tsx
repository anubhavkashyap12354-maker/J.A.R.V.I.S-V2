import { desktop, reconnect, hideWindow } from "./chat/desktop";
import { PanelBottomClose } from "lucide-react";
import { useRef, useState } from "react";
import {
  ArrowUp,
  CalendarDays,
  Lightbulb,
  ScanLine,
  Square,
  Trash2,
  Terminal,
} from "lucide-react";
import { Navigation } from "./ui/Navigation";
import { Settings, defaults } from "./ui/Settings";
import { Core } from "./ui/Core";
import { IconButton } from "./ui/IconButton";
import { Conversation } from "./chat/Conversation";
import { useChat } from "./chat/useChat";
import { stream, clearRemote } from "./chat/client";
import { useConnection } from "./chat/useConnection";
import { limit } from "./chat/types";
import { useHidden } from "./utils/useHidden";

export function App() {
  const chat = useChat(stream);
  const connected = useConnection();
  const [prefs, change] = useState(defaults);
  const [settings, open] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const empty = !chat.turns.length;
  const hidden = useHidden();
  const latest = chat.turns.at(-1)?.tool;
  const disabled = chat.busy || connected === false;
  function command(value: string) {
    if (disabled) return;
    if (value.endsWith(" ")) {
      setDraft((old) => value + old.slice(0, limit - value.length));
    } else chat.submit(value);
    input.current?.focus();
  }
  function reset() {
    chat.clear();
    clearRemote();
    setDraft("");
    input.current?.focus();
  }
  function send(text: string) {
    if (connected !== false && chat.submit(text)) setDraft("");
    input.current?.focus();
  }
  return (
    <div
      className={
        "shell " +
        (prefs.sidebar ? "" : "compact ") +
        (prefs.motion ? "still " : "") +
        (hidden ? "paused " : "") +
        prefs.intensity
      }
    >
      {prefs.sidebar && (
        <Navigation
          command={command}
          disabled={disabled}
          toggle={() => change({ ...prefs, sidebar: false })}
          settings={() => open(true)}
          reset={reset}
        />
      )}
      <main className="flex flex-col">
        <header className="flex items-center">
          {!prefs.sidebar && (
            <button
              className="restore"
              aria-label="Expand sidebar"
              onClick={() => change({ ...prefs, sidebar: true })}
            >
              ☰
            </button>
          )}
          <h1>Mission Control</h1>
          {desktop && (
            <IconButton label="Hide to tray" onClick={() => void hideWindow()}>
              <PanelBottomClose />
            </IconButton>
          )}
          {desktop && connected === false && (
            <button
              className="chip"
              title="Temporary tasks and notes are lost if the backend exits"
              onClick={() => void reconnect().catch(() => {})}
            >
              Reconnect
            </button>
          )}
          <small className="ml-auto">
            {connected === null
              ? "Connecting…"
              : connected
                ? "Backend connected"
                : "Backend unavailable"}
          </small>
          <div
            className={connected === false ? "status offline" : "status"}
            role="status"
          >
            <i />
            {connected === false
              ? "Offline"
              : chat.phase === "idle"
                ? latest
                  ? latest.error
                    ? "Command error"
                    : latest.challenge
                      ? "Confirm action"
                      : "Tool complete"
                  : "Ready"
                : chat.phase}
          </div>
          <small className="badge">DEMO MODE</small>
          {!empty && (
            <IconButton label="Clear conversation" onClick={reset}>
              <Trash2 />
            </IconButton>
          )}
        </header>
        <section
          className={
            "workspace flex flex-col items-center " +
            (empty ? "welcome" : "chat")
          }
        >
          <div className="hero">
            <Core phase={chat.phase} />
            {empty && (
              <>
                <h2>
                  How can I <em>assist?</em>
                </h2>
                <p>Choose a quick command or type your own.</p>
                <div className="suggestions flex justify-center flex-wrap gap-3">
                  {(
                    [
                      ["Plan my day", CalendarDays],
                      ["Brainstorm ideas", Lightbulb],
                      ["Show capabilities", ScanLine],
                    ] as const
                  ).map(([label, Icon]) => (
                    <button
                      className="chip"
                      key={label}
                      disabled={connected === false}
                      onClick={() => send(label)}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          {!empty && (
            <Conversation
              turns={chat.turns}
              command={command}
              disabled={disabled}
            />
          )}
          <div className="dock">
            <div className="composer flex items-center gap-3">
              <Terminal className="terminal" />
              <textarea
                ref={input}
                rows={1}
                aria-label="Message"
                value={draft}
                maxLength={limit}
                placeholder="Enter a command or ask a question…"
                onChange={(e) => setDraft(e.target.value.slice(0, limit))}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    if (!e.repeat) send(draft);
                  }
                }}
              />
              {draft.length >= 3500 && (
                <small>
                  {draft.length}/{limit}
                </small>
              )}
              {chat.busy ? (
                <IconButton
                  key="stop"
                  label="Stop generation"
                  onClick={chat.stop}
                >
                  <Square fill="currentColor" />
                </IconButton>
              ) : (
                <IconButton
                  key="send"
                  label="Send message"
                  disabled={!draft.trim() || connected === false}
                  onClick={() => send(draft)}
                >
                  <ArrowUp />
                </IconButton>
              )}
            </div>
            <p>
              Local tools · Simulated chat · Tasks and notes clear on backend
              restart
            </p>
          </div>
        </section>
      </main>
      {settings && (
        <Settings
          prefs={prefs}
          change={change}
          close={() => open(false)}
          clear={reset}
        />
      )}
    </div>
  );
}
