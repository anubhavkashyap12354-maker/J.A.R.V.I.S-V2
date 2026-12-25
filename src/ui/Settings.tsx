import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { IconButton } from "./IconButton";
import type { Quality } from "./activity";
export const defaults = {
  graphics: "Balanced" as Quality,
  motion: false,
  sidebar: true,
  intensity: "Normal",
};
type Preferences = typeof defaults;
export function Settings({
  prefs,
  change,
  close,
  clear,
}: {
  prefs: Preferences;
  change: (prefs: Preferences) => void;
  close: () => void;
  clear: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label="Settings" onCancel={close}>
      <div className="flex items-center justify-between">
        <h2>Settings</h2>
        <IconButton label="Close settings" onClick={close}>
          <X />
        </IconButton>
      </div>
      <label>
        Animation intensity
        <select
          value={prefs.intensity}
          disabled={prefs.motion}
          onChange={(e) => change({ ...prefs, intensity: e.target.value })}
        >
          {["Low", "Normal", "High"].map((level) => (
            <option key={level}>{level}</option>
          ))}
        </select>
      </label>
      <label>
        Graphics quality
        <select
          value={prefs.graphics}
          onChange={(e) =>
            change({ ...prefs, graphics: e.target.value as Quality })
          }
        >
          {["Low", "Balanced", "High"].map((q) => (
            <option key={q}>{q}</option>
          ))}
        </select>
      </label>
      <label>
        Reduced motion
        <input
          type="checkbox"
          checked={prefs.motion}
          onChange={() => change({ ...prefs, motion: !prefs.motion })}
        />
      </label>
      <label>
        Show sidebar
        <input
          type="checkbox"
          checked={prefs.sidebar}
          onChange={() => change({ ...prefs, sidebar: !prefs.sidebar })}
        />
      </label>
      <button
        className="chip"
        onClick={() => {
          clear();
          close();
        }}
      >
        Reset conversation
      </button>
    </dialog>
  );
}
