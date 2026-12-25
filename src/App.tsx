import { useVoice } from "./voice/useVoice";
import { VoiceCenter, VoiceStatus, MicControl } from "./voice/Voice";
import { displayState } from "./voice/session";
import { desktop, reconnect, hideWindow } from "./chat/desktop";
import { Archive } from "./ui/Archive";
import { selectConversation } from "./chat/client";
import { Database, PanelBottomClose } from "lucide-react";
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
import { Visualizer } from "./ui/Visualizer";
import { activity } from "./ui/activity";
import { useEffect } from "react";
import {
  PanelLeftOpen,
  History,
  SquarePen,
  Settings2,
  Focus,
  MessageSquare,
  ArrowUpRight,
  X,
  AudioLines,
} from "lucide-react";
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
  const [archive, showArchive] = useState(false);
  const [settings, open] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const empty = !chat.turns.length;
  const hidden = useHidden();
  const latest = chat.turns.at(-1)?.tool;
  const last = chat.turns.at(-1);
  const voice = useVoice(
    (text) => {
      setDraft(text);
      requestAnimationFrame(() => input.current?.focus());
    },
    last,
    connected,
    archive,
  );
  const disabled = chat.busy || connected === false || voice.capturing;
  function command(value: string) {
    if (disabled) return;
    voice.session.stop();
    showHistory(false);
    if (value.endsWith(" ")) {
      setDraft((old) => value + old.slice(0, limit - value.length));
    } else chat.submit(value);
    input.current?.focus();
  }
  function reset() {
    showHistory(false);
    voice.session.stop();
    chat.clear();
    clearRemote();
    setDraft("");
    input.current?.focus();
  }
  function send(text: string) {
    if (voice.capturing) return;
    voice.session.stop();
    if (connected !== false && chat.submit(text)) {
      setDraft("");
      showHistory(false);
    }
    input.current?.focus();
  }
  const [mode, modeSet] = useState<"main" | "focus" | "expanded">("main");
  const [history, showHistory] = useState(false);
  const [done, settle] = useState(0);

  useEffect(() => {
    if (last?.phase !== "idle") return;
    const timer = setTimeout(() => settle(last.id), 1800);
    return () => clearTimeout(timer);
  }, [last]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !settings && !archive && !voice.panel) {
        if (history) showHistory(false);
        else modeSet("main");
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [settings, history, archive, voice.panel]);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (last?.phase !== "idle" || !last.tool) return;
    const timer = setTimeout(() => setShown(last.id), 550);
    return () => clearTimeout(timer);
  }, [last]);
  const base = activity(connected, draft, last, done === last?.id);
  const taskState =
    base === "success" && last?.tool && shown !== last.id ? "executing" : base;
  const state = displayState(
    taskState,
    voice.snapshot.state,
    voice.options.muted,
  );
  const sidebar = prefs.sidebar && mode === "main";
  return (
    <div
      className={[
        "shell",
        mode,
        sidebar ? "" : "compact",
        prefs.motion ? "still" : "",
        hidden ? "paused" : "",
        prefs.intensity,
      ].join(" ")}
    >
      <header>
        <span className="logo" aria-hidden="true" />
        <strong>J.A.R.V.I.S.</strong>
        <h1>Mission Control</h1>
        <div className={"connection ml-auto " + (connected ? "online" : "")}>
          <i />
          {connected === null
            ? "Connecting…"
            : connected
              ? "Backend connected"
              : "Backend unavailable"}
        </div>
        {desktop && connected === false && (
          <button
            className="chip"
            onClick={() => void reconnect().catch(() => {})}
          >
            Reconnect
          </button>
        )}
        <small className="badge">DEMO MODE</small>
        {desktop && (
          <IconButton label="Hide to tray" onClick={() => void hideWindow()}>
            <PanelBottomClose />
          </IconButton>
        )}
        <IconButton
          label={mode === "focus" ? "Exit minimal mode" : "Minimal mode"}
          onClick={() => {
            voice.session.stop();
            modeSet(mode === "focus" ? "main" : "focus");
          }}
        >
          <Focus />
        </IconButton>
        {!desktop && (
          <button
            className="archive-open"
            aria-label="Memory Archive"
            disabled={disabled}
            onClick={() => {
              voice.session.stop();
              showArchive(true);
            }}
          >
            <Database />
            <span>Archive</span>
          </button>
        )}
        {!desktop && (
          <IconButton
            label="Voice Control Center"
            onClick={() => {
              voice.session.stop();
              voice.show(true);
            }}
          >
            <AudioLines />
          </IconButton>
        )}
        <IconButton
          label="Settings"
          onClick={() => {
            voice.session.stop();
            open(true);
          }}
        >
          <Settings2 />
        </IconButton>
      </header>
      <main>
        {sidebar && (
          <Navigation
            command={command}
            disabled={disabled}
            active={connected === true && !hidden}
            toggle={() => change({ ...prefs, sidebar: false })}
          />
        )}
        {!sidebar && mode === "main" && (
          <IconButton
            label="Expand sidebar"
            onClick={() => change({ ...prefs, sidebar: true })}
          >
            <PanelLeftOpen />
          </IconButton>
        )}
        {mode !== "focus" && (
          <Visualizer
            {...{
              state,
              level: voice.level,
              phase: chat.phase,
              expanded: mode === "expanded",
              expand: () => {
                voice.session.stop();
                modeSet(mode === "expanded" ? "main" : "expanded");
              },
              paused: hidden || settings || archive,
              quality: prefs.graphics,
              intensity: prefs.intensity,
              still: prefs.motion,
            }}
          />
        )}
        {mode !== "expanded" && (
          <section className="workspace">
            <div className="bar">
              <h2>
                <MessageSquare />
                Conversation
              </h2>
              <IconButton
                label="Command history"
                onClick={() => showHistory(!history)}
              >
                <History />
              </IconButton>
              <IconButton
                label="New chat"
                onClick={() => {
                  reset();
                  showHistory(false);
                }}
              >
                <SquarePen />
              </IconButton>
              {!empty && (
                <IconButton
                  label="Clear conversation"
                  onClick={() => {
                    reset();
                    showHistory(false);
                  }}
                >
                  <Trash2 />
                </IconButton>
              )}
            </div>
            {history ? (
              <div className="history">
                <div className="bar">
                  Command history
                  <IconButton
                    label="Close history"
                    onClick={() => showHistory(false)}
                  >
                    <X />
                  </IconButton>
                </div>
                <p>Choose a command to edit it before sending.</p>
                {chat.turns.length === 0 && <p>No commands this session.</p>}
                {[...chat.turns].reverse().map((t) => (
                  <button
                    key={t.id}
                    disabled={
                      voice.capturing || t.prompt.startsWith("/confirm ")
                    }
                    onClick={() => {
                      setDraft(t.prompt);
                      showHistory(false);
                      input.current?.focus();
                    }}
                  >
                    {t.prompt.startsWith("/confirm ")
                      ? "Confirm action"
                      : t.prompt}
                  </button>
                ))}
              </div>
            ) : empty ? (
              <div className="intro">
                <div className="wave">
                  <AudioLines />
                </div>
                <h2>How can I assist?</h2>
                <p>Run a local command or try a simulated conversation.</p>
                <div className="suggestions">
                  {(
                    [
                      ["Plan my day", CalendarDays],
                      ["Brainstorm ideas", Lightbulb],
                      ["Show capabilities", ScanLine],
                    ] as const
                  ).map(([label, Icon]) => (
                    <button
                      key={label}
                      className="chip"
                      disabled={disabled}
                      onClick={() => send(label)}
                    >
                      <Icon />
                      {label}
                      <ArrowUpRight />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <Conversation
                turns={chat.turns}
                command={command}
                disabled={disabled}
              />
            )}{" "}
            <div className="dock">
              {!voice.panel && <VoiceStatus v={voice} still={prefs.motion} />}
              <div className="composer flex items-center gap-3">
                {desktop ? (
                  <Terminal className="terminal" />
                ) : (
                  <MicControl
                    v={voice}
                    disabled={disabled || !!draft.trim()}
                    begin={() => showHistory(false)}
                  />
                )}
                <textarea
                  ref={input}
                  readOnly={voice.capturing}
                  rows={1}
                  aria-label="Message"
                  value={draft}
                  maxLength={limit}
                  placeholder="Enter a command…"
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
                    disabled={!draft.trim() || disabled}
                    onClick={() => send(draft)}
                  >
                    <ArrowUp />
                  </IconButton>
                )}
              </div>
              <div className="helper">
                <span role="status">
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
                </span>
                <span title="Chat is simulated. Local tools use real data.">
                  Shift + Enter for newline
                </span>
              </div>
            </div>
          </section>
        )}
      </main>{" "}
      {archive && (
        <Archive
          close={() => showArchive(false)}
          reset={reset}
          load={(id, turns) => {
            reset();
            selectConversation(id);
            chat.load(turns);
            modeSet("main");
            showArchive(false);
          }}
        />
      )}
      {voice.panel && <VoiceCenter v={voice} still={prefs.motion} />}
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
