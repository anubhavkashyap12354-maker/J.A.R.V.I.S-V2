import type { Phase } from "../chat/types";

// Layer closed, phase-shifted waves to form the filament surface.
function filament(i: number) {
  const a = (i * Math.PI) / 36;
  return (
    Array.from({ length: 181 }, (_, j) => {
      const t = (j * Math.PI) / 90;
      const r = 86 + 17 * Math.sin(3 * t + a) + 9 * Math.cos(2 * t - 2 * a);
      return (
        (j ? "L" : "M") +
        (r * Math.cos(t)).toFixed(2) +
        " " +
        (r * Math.sin(t)).toFixed(2)
      );
    }).join("") + "Z"
  );
}
const waves = Array.from({ length: 72 }, (_, i) => (
  <path key={i} d={filament(i)} />
));
const ticks = Array.from({ length: 120 }, (_, i) => (
  <path
    key={i}
    transform={"rotate(" + 3 * i + ")"}
    d={i % 10 ? "M0 -138v3" : "M0 -142v10"}
  />
));
export function Core({ phase }: { phase: Phase }) {
  return (
    <svg
      className={"core " + phase}
      viewBox="-170 -170 340 340"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle r="150" opacity=".2" strokeWidth=".7" />
      <g opacity=".65">{ticks}</g>
      <g className="spin">
        <circle r="150" strokeDasharray="45 15 3 172.62" strokeWidth="2" />
        <circle r="123" opacity=".5" strokeDasharray="130 63.2" />
        <circle cy="-150" r="3" fill="currentColor" />
        <circle cy="150" r="3" fill="currentColor" />
      </g>
      <g className="flow" strokeWidth=".58" opacity=".78">
        {waves}
      </g>
      <g className="spin" strokeWidth=".45" opacity=".45" stroke="white">
        {waves}
      </g>
      <circle r="49" strokeDasharray="1 4" opacity=".65" />
      <path
        className="pulse"
        strokeWidth="2.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        d="M-32 0h7l4-7 5 16 6-24 6 35 7-43 6 35 6-20 5 13 4-5h8"
      />
    </svg>
  );
}
