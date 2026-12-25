import { useEffect, useState } from "react";
import {
  Cpu,
  MemoryStick,
  Timer,
  ListChecks,
  NotebookPen,
  Calculator,
  BookOpen,
  ChevronRight,
  Activity,
  PanelLeftClose,
} from "lucide-react";
import { IconButton } from "./IconButton";
import { desktop } from "../chat/desktop";
type Snapshot = {
  samples: number[];
  free: number;
  total: number;
  uptime: number;
  cores: number;
  model: string;
};
function Telemetry({ active }: { active: boolean }) {
  const [data, set] = useState<Snapshot>();
  useEffect(() => {
    if (!active || desktop || !window.matchMedia) {
      set(undefined);
      return;
    }
    const life = new AbortController();
    async function sample() {
      try {
        const res = await fetch("/api/telemetry", {
          headers: { "X-Jarvis": "local" },
          signal: AbortSignal.any([life.signal, AbortSignal.timeout(1800)]),
        });
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!Array.isArray(result.samples)) throw Error();
        if (!life.signal.aborted) set(result);
      } catch {
        if (!life.signal.aborted) set(undefined);
      }
    }
    void sample();
    const timer = setInterval(sample, 2000);
    return () => {
      life.abort();
      clearInterval(timer);
    };
  }, [active]);
  const samples = data?.samples ?? [];
  const step = 216 / Math.max(1, samples.length - 1);
  const points = samples
    .map((n, i) =>
      [216 - (samples.length - i - 1) * step, 58 - 0.56 * n].join(","),
    )
    .join(" ");
  const pct = data?.total ? 100 * (1 - data.free / data.total) : null;
  return (
    <div className="readings">
      <div className="metric">
        <Cpu />
        CPU usage<strong>{samples.length ? samples.at(-1) + "%" : "—"}</strong>
      </div>
      <svg
        className="trace"
        viewBox="0 0 216 60"
        preserveAspectRatio="none"
        aria-label="Recent CPU usage, 0 to 100 percent"
      >
        <defs>
          <linearGradient id="area" x2="0" y2="1">
            <stop stopColor="#21cfff" stopOpacity=".4" />
            <stop offset="1" stopColor="#21cfff" stopOpacity=".03" />
          </linearGradient>
        </defs>
        {samples.length > 0 && (
          <>
            <polygon
              points={
                points +
                " 216,60 " +
                (216 - (samples.length - 1) * step) +
                ",60"
              }
              fill="url(#area)"
            />
            <polyline
              points={points}
              fill="none"
              stroke="var(--cyan)"
              strokeWidth="1.5"
            />
            <circle
              cx="216"
              cy={58 - 0.56 * samples.at(-1)!}
              r="2.5"
              fill="var(--cyan)"
            />
          </>
        )}
      </svg>
      <p>{data?.model?.split(" w/")[0] ?? "Sampling unavailable"}</p>
      <div className="metric">
        <MemoryStick />
        Memory<strong>{pct !== null ? Math.round(pct) + "%" : "—"}</strong>
      </div>
      <div className="meter">
        <div style={{ width: (pct ?? 0) + "%" }} />
      </div>
      <p>
        {data && pct !== null
          ? ((data.total - data.free) / 2 ** 30).toFixed(1) +
            " / " +
            (data.total / 2 ** 30).toFixed(1) +
            " GiB"
          : "Unavailable"}
      </p>
      <div className="metric">
        <Timer />
        Uptime
        <strong>
          {data
            ? Math.floor(data.uptime / 3600) +
              "h " +
              Math.floor((data.uptime / 60) % 60) +
              "m"
            : "—"}
        </strong>
      </div>
    </div>
  );
}
export function Navigation({
  command,
  disabled,
  toggle,
  active,
}: {
  command: (v: string) => void;
  disabled: boolean;
  toggle: () => void;
  active: boolean;
}) {
  return (
    <aside>
      <div className="bar">
        <button
          disabled={disabled}
          aria-label="System"
          onClick={() => command("/system")}
        >
          <Activity />
          System
        </button>
        <IconButton label="Collapse sidebar" onClick={toggle}>
          <PanelLeftClose />
        </IconButton>
      </div>
      <Telemetry active={active} />
      <nav>
        <small>Workspace</small>
        {(
          [
            ["Tasks", ListChecks, "/tasks"],
            ["Notes", NotebookPen, "/notes"],
            ["Calculator", Calculator, "/calc "],
            ["Commands", BookOpen, "/help"],
          ] as const
        ).map(([name, Icon, value]) => (
          <button key={name} disabled={disabled} onClick={() => command(value)}>
            <Icon />
            {name}
            <ChevronRight />
          </button>
        ))}
        <p className="temporary">Tasks &amp; notes reset on backend restart.</p>
      </nav>
    </aside>
  );
}
