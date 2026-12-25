import { it, expect } from "vitest";
import { activity, adapt, levels } from "../ui/activity";
import type { Turn } from "../chat/types";
const turn: Turn = { id: 1, prompt: "hi", answer: "ok", phase: "idle" };
it("tracks command input, processing, generation and completion", () => {
  expect(activity(true, "", undefined, false)).toBe("idle");
  expect(activity(true, "hi", undefined, false)).toBe("receiving");
  expect(activity(true, "", { ...turn, phase: "processing" }, false)).toBe(
    "processing",
  );
  expect(activity(true, "", { ...turn, phase: "streaming" }, false)).toBe(
    "generating",
  );
  expect(activity(true, "", turn, false)).toBe("success");
  expect(activity(true, "", turn, true)).toBe("idle");
});
it("distinguishes tool work, confirmation, failed operations and disconnection", () => {
  expect(
    activity(
      true,
      "",
      { ...turn, phase: "processing", executing: true },
      false,
    ),
  ).toBe("executing");
  const challenge = {
    ...turn,
    tool: { id: "task.clear", challenge: "pending", text: "Clear?" },
  };
  expect(activity(true, "", challenge, true)).toBe("confirmation");
  expect(activity(false, "", challenge, true)).toBe("offline");
  expect(
    activity(
      true,
      "",
      { ...turn, tool: { id: "calc", error: true, text: "Invalid" } },
      false,
    ),
  ).toBe("error");
  expect(activity(true, "", { ...turn, phase: "cancelled" }, false)).toBe(
    "cancelled",
  );
});
it("lowers graphics under load and respects the selected ceiling", () => {
  expect(adapt("High", 25, "High")).toBe("Balanced");
  expect(adapt("Balanced", 22, "Balanced")).toBe("Low");
  expect(adapt("Low", 60, "Low")).toBe("Low");
  expect(adapt("Low", 58, "High")).toBe("Balanced");
  expect(adapt("Balanced", 48, "High")).toBe("Balanced");
  expect(levels.High.dpr).toBeLessThan(2);
});
