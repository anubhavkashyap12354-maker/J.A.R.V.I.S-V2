import {
  Component,
  lazy,
  Suspense,
  useRef,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Expand, Shrink, Orbit, RotateCcw } from "lucide-react";
import { Core } from "./Core";
import { IconButton } from "./IconButton";
import { states, type Activity, type Quality } from "./activity";
import type { Phase } from "../chat/types";
const Scene = lazy(() => import("./Scene"));
class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function available() {
  try {
    if (!window.WebGL2RenderingContext) return false;
    const ctx = document.createElement("canvas").getContext("webgl2");
    ctx?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!ctx;
  } catch {
    return false;
  }
}
export function Visualizer({
  level,
  state,
  phase,
  expanded,
  expand,
  paused: suspended,
  quality,
  intensity,
  still,
}: {
  level?: { current: number };
  state: Activity;
  phase: Phase;
  expanded: boolean;
  expand: () => void;
  paused: boolean;
  quality: Quality;
  intensity: string;
  still: boolean;
}) {
  const surface = useRef<HTMLElement>(null);
  const [offscreen, hide] = useState(false);
  const paused = suspended || offscreen;
  useEffect(() => {
    if (!surface.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) =>
      hide(!entry.isIntersecting),
    );
    observer.observe(surface.current);
    return () => observer.disconnect();
  }, []);
  const [webgl, set] = useState(available);
  const [angle, rotate] = useState(0);
  const lost = useCallback(() => set(false), []);
  const [reduce, motion] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const update = () => motion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const fallback = (
    <div className="fallback">
      <Core phase={phase} />
      <small>2D fallback</small>
    </div>
  );
  return (
    <section
      ref={surface}
      className={"visual " + phase}
      data-state={state}
      data-motion={paused ? "paused" : still || reduce ? "reduced" : "animated"}
    >
      <div className="bar">
        <h2>
          <Orbit />
          Intelligence core
        </h2>
        <IconButton
          label={expanded ? "Restore panels" : "Expand visualization"}
          onClick={expand}
        >
          {expanded ? <Shrink /> : <Expand />}
        </IconButton>
      </div>
      <div
        className="view"
        role="group"
        aria-label="Intelligence core. Drag or use arrow keys to rotate"
        tabIndex={0}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            rotate((a) => a + e.movementX * 0.009);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            rotate((a) => a + (e.key === "ArrowLeft" ? -0.2 : 0.2));
          }
        }}
      >
        {webgl ? (
          <Boundary fallback={fallback}>
            <Suspense fallback={<Core phase={phase} />}>
              <Scene
                {...{
                  state,
                  level,
                  expanded,
                  paused,
                  quality,
                  intensity,
                  angle,
                  lost,
                }}
                still={still || reduce}
              />
            </Suspense>
          </Boundary>
        ) : (
          fallback
        )}
      </div>
      <div className="state" style={{ color: states[state][1] }}>
        <span />
        {states[state][0]}
        <span />
      </div>
      <div className="rotate">
        {angle !== 0 ? (
          <button onClick={() => rotate(0)}>
            <RotateCcw />
            Reset view
          </button>
        ) : webgl ? (
          "Drag to rotate"
        ) : (
          ""
        )}
      </div>
    </section>
  );
}
