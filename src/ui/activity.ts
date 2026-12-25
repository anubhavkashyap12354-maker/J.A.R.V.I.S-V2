import type { Turn } from "../chat/types";
export const states = {
  requesting: ["Microphone permission", "#ffc67a", 0.5],
  listening: ["Listening", "#44ffba", 1.6],
  transcribing: ["Transcribing", "#97baff", 2.3],
  starting: ["Preparing speech", "#c5aeff", 1.1],
  speaking: ["Speaking", "#d39cff", 1.85],
  muted: ["Speech muted", "#8b9eb9", 0.45],
  voiceError: ["Voice error", "#ff708c", 0.6],
  idle: ["Standby", "#53dcff", 1],
  receiving: ["Receiving input", "#98f8ff", 1.3],
  processing: ["Processing", "#b597ff", 2.3],
  generating: ["Simulated response", "#658bff", 2.8],
  executing: ["Local tool activity", "#35ffe1", 3],
  confirmation: ["Awaiting confirmation", "#ffbb60", 0.65],
  success: ["Complete", "#58efae", 1.6],
  error: ["Command error", "#ff617f", 0.5],
  offline: ["Disconnected", "#8192af", 0.18],
  cancelled: ["Cancelled", "#e3ab76", 0.45],
} as const;
export type Activity = keyof typeof states;
export function activity(
  online: boolean | null,
  draft: string,
  last: Turn | undefined,
  settled: boolean,
): Activity {
  if (online === false) return "offline";
  if (last?.phase === "processing")
    return last.executing ? "executing" : "processing";
  if (last?.phase === "streaming")
    return last.tool ? "executing" : "generating";
  if (last?.tool?.challenge) return "confirmation";
  if (draft.length) return "receiving";
  if (last?.phase === "error" || last?.tool?.error) return "error";
  if (last?.phase === "cancelled") return "cancelled";
  return last && !settled ? "success" : "idle";
}
export const levels = {
  Low: { particles: 600, dpr: 1 },
  Balanced: { particles: 1600, dpr: 1.35 },
  High: { particles: 3200, dpr: 1.75 },
};
export type Quality = keyof typeof levels;
export function adapt(current: Quality, fps: number, cap: Quality): Quality {
  if (fps < 35) return current === "High" ? "Balanced" : "Low";
  if (fps > 55 && cap !== current) return current === "Low" ? "Balanced" : cap;
  return current;
}
