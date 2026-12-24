import { useLayoutEffect, useRef } from "react";
import { ToolPanel } from "./ToolPanel";
import type { Turn } from "./types";
export function Conversation({
  turns,
  command,
  disabled,
}: {
  turns: Turn[];
  command: (value: string) => void;
  disabled: boolean;
}) {
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);
  return (
    <div className="log" role="log" ref={log}>
      {turns.map((t) => (
        <article key={t.id}>
          <p className="user">
            {t.prompt.startsWith("/confirm ") ? "Confirm action" : t.prompt}
          </p>
          {t.tool ? (
            <ToolPanel
              result={t.tool}
              command={command}
              active={!disabled && t === turns.at(-1)}
            />
          ) : (
            <>
              <small>
                {t.phase === "processing" ? "ROUTING" : "SIMULATED CHAT"}
              </small>
              <p>
                {t.answer}
                {t.phase === "processing" && "Checking command…"}
              </p>
            </>
          )}
          {t.phase === "error" && (
            <p role="alert">
              Request failed. Send another message to continue.
            </p>
          )}
          {t.phase === "cancelled" && (
            <p className="muted">Generation stopped</p>
          )}
        </article>
      ))}
    </div>
  );
}
