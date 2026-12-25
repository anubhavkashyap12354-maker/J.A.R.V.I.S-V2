// @vitest-environment node
import { it, expect } from "vitest";
import { utilization, telemetry } from "./telemetry.ts";
const start = { idle: 80, total: 100, model: "local", cores: 4 };
it("measures utilization from elapsed CPU counters", () => {
  expect(utilization(start, { ...start, total: 300, idle: 130 })).toBe(75);
  expect(utilization(start, start)).toBeNull();
  expect(utilization(start, { ...start, total: 200, cores: 2 })).toBeNull();
  expect(utilization(start, { ...start, total: 110, idle: 99 })).toBeNull();
});
it("never fills a telemetry history with invented values", () => {
  const current = telemetry()();
  expect(current.samples).toEqual([]);
  expect(current.total).toBeGreaterThan(0);
  expect(current.free).toBeLessThanOrEqual(current.total);
  expect(current.uptime).toBeGreaterThan(0);
});
