// @vitest-environment node
import { it, expect, vi } from "vitest";
import * as os from "node:os";
import { calculate } from "./calculator.ts";
import { route } from "./router.ts";
import { createTools } from "./index.ts";
import { Executor } from "./executor.ts";
import { Orchestrator } from "../orchestrator.ts";
import { Registry } from "../providers.ts";
import { demo } from "../demo.ts";
const signal = new AbortController().signal;
function session() {
  const tools = createTools();
  return (input: string, id = "main") =>
    tools.execute(id, route(input)!, signal);
}
it("registers a permitted tool and rejects duplicates, unknown tools and permission mismatches", () => {
  const reg = new Executor();
  const tool = {
    id: "calc",
    permission: "read" as const,
    valid: () => true,
    description: "number",
    error: "Invalid",
    run: () => ({ text: "ok" }),
  };
  reg.register(tool);
  expect(reg.execute("a", { id: "calc", arg: "2" }, signal).text).toBe("ok");
  expect(() => reg.register(tool)).toThrow();
  expect(() =>
    new Executor().register({ ...tool, id: "task.clear" }),
  ).toThrow();
  expect(() => reg.register({ ...tool, id: "unknown" })).toThrow();
  expect(reg.execute("a", { id: "unknown", arg: "" }, signal).error).toBe(true);
});
it("normalizes tool exceptions", () => {
  const reg = new Executor().register({
    id: "calc",
    permission: "read",
    valid: () => true,
    description: "number",
    error: "Invalid",
    run: () => {
      throw Error("private details");
    },
  });
  expect(reg.execute("a", { id: "calc", arg: "2" }, signal)).toEqual({
    id: "calc",
    error: true,
    text: "Invalid",
  });
});
it("routes explicit and natural requests and preserves ordinary chat", () => {
  expect(route("what is 15% of 200?")).toEqual({
    id: "calc",
    arg: "15% * 200",
  });
  expect(route("show my tasks")?.id).toBe("task.list");
  expect(route("What time is it?")?.id).toBe("date");
  expect(route("show system information")?.id).toBe("system");
  expect(route("what day will it be in 7 days?")?.arg).toBe("7");
  expect(route("Brainstorm ideas")).toBeNull();
});
it("rejects ambiguity and missing arguments without changing state", () => {
  const run = session();
  for (const input of [
    "/task add",
    "/task complete 1 2",
    "/task clear yes",
    "/unknown",
    "delete task 1 or 2",
    "create task alpha and delete task 2",
    "/note get",
    "/note search",
    "/calc",
    "/system now",
    "/task add " + "x".repeat(121),
    "/note add " + "x".repeat(1001),
  ])
    expect(run(input).error, input).toBe(true);
  expect(run("/tasks").items).toEqual([]);
  expect(run("/notes").items).toEqual([]);
});
it("computes precedence, powers, unary signs, decimals and percentages", () => {
  expect(calculate("2^3^2")).toBe(512);
  expect(calculate("-2^2")).toBe(-4);
  expect(calculate("(8-2)*4/3+1")).toBe(9);
  expect(calculate("0.1+0.2")).toBe(0.3);
  expect(session()("/calc 12.5% of 80").text).toBe("10");
});
it("rejects malformed expressions and undefined operations", () => {
  for (const s of [
    "",
    "2..3",
    "1/0",
    "(2",
    "2 2",
    "0^0",
    "(-1)^.5",
    "2**3",
    "alert(1)",
    "Infinity",
    "1;2",
  ])
    expect(() => calculate(s), s).toThrow();
});
it("caps arithmetic depth, token count, magnitudes and exponent", () => {
  for (const s of [
    "(".repeat(20) + "1" + ")".repeat(20),
    "1+".repeat(40) + "1",
    "1" + " ".repeat(200),
    "10^13",
    "0.000000000001^100",
    "1^101",
  ])
    expect(() => calculate(s)).toThrow();
});
it("uses the local clock and calendar offsets", () => {
  const run = session(),
    today = new Date();
  expect(run("/time").text).toContain(
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  expect(run("/date").text).toContain(
    today.toLocaleDateString("en-US", { dateStyle: "full" }),
  );
  today.setDate(today.getDate() - 3);
  expect(run("3 days ago").text).toContain(
    today.toLocaleDateString("en-US", { dateStyle: "full" }),
  );
});
it("matches OS observations and explicitly omits CPU usage", () => {
  const metrics = Object.fromEntries(session()("/system").metrics!);
  expect(metrics.CPU).toBe(os.cpus()[0]?.model.trim() || "Unavailable");
  expect(metrics["Logical processors"]).toBe(String(os.cpus().length));
  expect(metrics["Total memory"]).toBe(
    (os.totalmem() / 2 ** 30).toFixed(2) + " GiB",
  );
  expect(metrics["Available memory"]).toMatch(/GiB/);
  expect(metrics["Memory used"]).toMatch(/%/);
  expect(metrics["CPU utilization"]).toContain("Unavailable");
  expect(metrics["Operating system"]).toContain(os.arch());
  expect(metrics.Uptime).toMatch(/\d+m/);
});
it("creates, lists, completes, reopens and removes a task", () => {
  const run = session();
  expect(run("add task: Read").items?.[0]).toEqual({
    id: 1,
    text: "Read",
    done: false,
  });
  expect(run("complete task 1").items?.[0].done).toBe(true);
  expect(run("mark task 1 incomplete").items?.[0].done).toBe(false);
  const code = run("/task remove 1").challenge;
  expect(code).toBeTruthy();
  expect(run("/tasks", "other").items).toHaveLength(1);
  expect(run("/confirm " + code).items).toHaveLength(0);
});
it("creates, retrieves, searches and confirms note deletion", () => {
  const run = session();
  run("save note: Blue Ocean");
  expect(run("show note 1").text).toBe("Blue Ocean");
  expect(run("search notes for ocean").items).toHaveLength(1);
  expect(run("/note search moon").items).toHaveLength(0);
  run("/note delete 1");
  run("/cancel");
  expect(run("/notes").items).toHaveLength(1);
  const code = run("delete note 1").challenge;
  expect(run("/confirm " + code).items).toHaveLength(0);
  expect(run("/confirm " + code).error).toBe(true);
});
it("binds confirmations to session, revision, deadline and action", () => {
  const run = session();
  run("/task add A");
  const code = run("/task clear").challenge;
  expect(run("/confirm " + code, "other").error).toBe(true);
  run("/task add B", "other");
  expect(run("/confirm " + code).error).toBe(true);
  const old = run("/task clear").challenge;
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61000);
  try {
    expect(run("/confirm " + old).error).toBe(true);
  } finally {
    now.mockRestore();
  }
  expect(run("/tasks").items).toHaveLength(2);
  expect(run("/confirm " + run("/task clear").challenge).items).toHaveLength(0);
});
it("caps both stores and starts each backend empty", () => {
  for (const kind of ["task", "note"]) {
    const run = session();
    for (let i = 0; i < 20; i++) run("/" + kind + " add " + i);
    expect(run("/" + kind + " add excess").error).toBe(true);
    expect(run("/" + kind + "s").items).toHaveLength(20);
    expect(session()("/" + kind + "s").items).toHaveLength(0);
  }
});
it("cancels before mutation and never executes commands from history", async () => {
  const service = new Orchestrator(new Registry().register(demo));
  const controller = new AbortController();
  const req = {
    conversation: "a",
    provider: "demo",
    context: [{ prompt: "/task add hidden", answer: "" }],
  };
  const stream = service.run(req, controller.signal);
  await stream.next();
  controller.abort();
  expect((await stream.next()).value).toEqual({ type: "cancelled" });
  req.context.push({ prompt: "/tasks", answer: "" });
  const events = await Array.fromAsync(service.run(req, signal));
  expect(events.map((e) => e.type)).toEqual(["started", "tool", "completed"]);
  expect(events[1]).toMatchObject({ result: { items: [] } });
});
