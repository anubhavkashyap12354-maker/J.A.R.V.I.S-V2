import {
  Orbit,
  BrainCircuit,
  Telescope,
  ListChecks,
  NotebookPen,
  Activity,
  Calculator,
  CircleHelp,
  Settings2,
  PanelLeft,
  SquarePen,
} from "lucide-react";
import { IconButton } from "./IconButton";
export function Navigation({
  command,
  disabled,
  toggle,
  settings,
  reset,
}: {
  disabled: boolean;
  command: (value: string) => void;
  toggle: () => void;
  settings: () => void;
  reset: () => void;
}) {
  return (
    <aside className="flex flex-col">
      <div className="brand flex items-center">
        <svg
          width="36"
          height="40"
          viewBox="0 0 36 40"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M18 2 34 11v18l-16 9L2 29V11Z"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="M10 14h14v11l-6 3.5-6-3.5v-4"
            stroke="currentColor"
            strokeWidth="3"
          />
        </svg>
        <strong>J.A.R.V.I.S.</strong>
      </div>
      <nav className="flex flex-col gap-2">
        <button onClick={reset} title="New chat" aria-label="New chat">
          <SquarePen />
          <span>New chat</span>
        </button>
        <div className="selected" aria-current="page" title="Mission Control">
          <Orbit />
          <span>Mission Control</span>
        </div>
        <small>LOCAL TOOLS</small>
        {(
          [
            ["Calculator", Calculator, "/calc "],
            ["System", Activity, "/system"],
            ["Tasks", ListChecks, "/tasks"],
            ["Notes", NotebookPen, "/notes"],
            ["Commands", CircleHelp, "/help"],
          ] as const
        ).map(([name, Icon, value]) => (
          <button
            key={name}
            disabled={disabled}
            aria-label={name}
            title={name}
            onClick={() => command(value)}
          >
            <Icon />
            <span>{name}</span>
          </button>
        ))}
        {(
          [
            ["Memory", BrainCircuit],
            ["Research", Telescope],
          ] as const
        ).map(([name, Icon]) => (
          <button
            key={name}
            disabled
            title={name + " · Coming soon"}
            aria-label={name + " coming soon"}
          >
            <Icon />
            <span>{name}</span>
            <b>SOON</b>
          </button>
        ))}
      </nav>
      <footer className="mt-auto">
        <button onClick={settings} title="Settings" aria-label="Settings">
          <Settings2 />
          <span>Settings</span>
        </button>
        <IconButton label={"Collapse sidebar"} onClick={toggle}>
          <PanelLeft />
          <span>Collapse sidebar</span>
        </IconButton>
      </footer>
    </aside>
  );
}
