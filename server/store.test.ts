// @vitest-environment node
import { afterEach, beforeEach, it, expect } from "vitest";
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store, validateBackup } from "./store.ts";
import { route } from "./tools/router.ts";
import { createTools } from "./tools/index.ts";
import { Orchestrator } from "./orchestrator.ts";
import { Registry } from "./providers.ts";
import { demo } from "./demo.ts";
import { makeApi, listen } from "./api.ts";
let dir: string, file: string, s: Store, tools: ReturnType<typeof createTools>;
const signal = new AbortController().signal;
function run(text: string, id = "test") {
  return tools.execute(id, route(text)!, signal);
}
function reopen(fts = true) {
  s.close();
  s = new Store(file, fts);
  tools = createTools(s);
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "jarvis-db-"));
  file = join(dir, "isolated.sqlite");
  s = new Store(file);
  tools = createTools(s);
});
afterEach(() => {
  s.close();
  rmSync(dir, { recursive: true, force: true });
});
it("migrates once and refuses future versions", () => {
  expect(s.one("PRAGMA user_version")?.user_version).toBe(2);
  expect(s.one("PRAGMA foreign_keys")?.foreign_keys).toBe(1);
  reopen();
  expect(s.one("PRAGMA integrity_check")?.integrity_check).toBe("ok");
  s.db.exec("PRAGMA user_version=3");
  expect(() => reopen()).toThrow();
});
it("rolls transactions back and enforces foreign keys", () => {
  expect(() =>
    s.tx(() => {
      s.add("tasks", "one");
      s.run(
        "INSERT INTO messages(conversation,role,text,status) VALUES('missing','user','a','completed')",
      );
    }),
  ).toThrow();
  expect(s.count("tasks")).toBe(0);
});
it("persists edits and preserves task completion and identifiers on restart", () => {
  run("/task add Read");
  run("/task complete 1");
  run("/task edit 1 Study");
  run("/note add Amber");
  run("/note edit 1 Blue");
  reopen();
  expect(run("/tasks").items).toEqual([{ id: 1, text: "Study", done: true }]);
  expect(run("/note get 1").text).toBe("Blue");
  const c = run("/note delete 1").challenge;
  expect(run("/confirm " + c).items).toEqual([]);
  expect(run("/note add Green").items?.[0].id).toBe(2);
});
it("requires explicit saves and handles duplicates and labels", () => {
  run("/remember Blue sky");
  expect(run("/remember BLUE  sky").text).toContain("Already");
  run("/memory label 1 Science|climate, weather");
  run("/memory edit 1 Winds");
  expect(run("/recall weather").items).toEqual([{ id: 1, text: "Winds" }]);
  expect(run("/memory get 1").text).toBe("Winds");
  expect(s.count("memories")).toBe(1);
});
it("indexes pages with FTS5 and uses parameterized fallback", () => {
  for (let i = 0; i < 12; i++) run("/remember Writing " + i);
  expect(s.fts).toBe(true);
  expect(run("/recall writ").items).toHaveLength(10);
  expect(run("/memories 2").items).toHaveLength(2);
  reopen(false);
  expect(run("/recall writ").items).toHaveLength(10);
  expect(run("/recall ' OR 1=1 --").items).toHaveLength(0);
  expect(run("/recall %").items).toHaveLength(0);
  expect(run("/memories -2").error).toBe(true);
});
it("keeps stored commands and SQL inert", () => {
  run("/remember /task clear");
  run("/remember Robert'); DROP TABLE memories;--");
  expect(run("/memory get 1").text).toBe("/task clear");
  expect(run("/memory get 2").text).toContain("DROP");
  expect(s.count("memories")).toBe(2);
});
it("checks challenge ownership, cancellation and replay", () => {
  run("/remember Blue");
  const c = run("/forget 1").challenge;
  expect(run("/confirm " + c, "other").error).toBe(true);
  run("/cancel");
  expect(run("/confirm " + c).error).toBe(true);
  expect(s.count("memories")).toBe(1);
  const d = run("/forget 1").challenge;
  expect(run("/confirm " + d).text).toBe("Deleted.");
  expect(run("/confirm " + d).error).toBe(true);
});
it("filters common secrets, including opted-in history", () => {
  expect(s.begin("a", "demo")).toBeUndefined();
  s.history = true;
  for (const text of [
    "password: hidden",
    "API_KEY=example",
    "Bearer abc",
    "access_token=example",
    "sk-example1234",
    "github_pat_example123",
  ]) {
    expect(run("/remember " + text).error).toBe(true);
    expect(run("/note add " + text).error).toBe(true);
    expect(s.begin("x", text)).toBeUndefined();
  }
  expect(s.count("messages")).toBe(0);
});
it("recovers interrupted messages, pages in pairs and cascades confirmed deletion", () => {
  s.history = true;
  for (let i = 0; i < 10; i++)
    s.finish(s.begin("a", "test " + i)!, "reply", "completed");
  s.begin("a", "unfinished");
  reopen();
  expect(s.history).toBe(true);
  expect(s.messages("a", 1).at(-1)?.status).toBe("interrupted");
  expect(s.messages("a", 2)).toHaveLength(2);
  const c = run("/conversation delete a").challenge;
  expect(s.count("messages")).toBe(22);
  run("/confirm " + c);
  expect(s.count("messages")).toBe(0);
});
it("records cancellation without logging tools or confirmation IDs", async () => {
  s.history = true;
  const service = new Orchestrator(new Registry().register(demo), 5000, s);
  const request = (prompt: string) =>
    service.run(
      {
        provider: "demo",
        conversation: "test",
        context: [{ prompt, answer: "" }],
      },
      signal,
    );
  await Array.fromAsync(request("/remember blue"));
  await Array.fromAsync(request("/forget 1"));
  expect(s.count("messages")).toBe(0);
  const stream = request("hello");
  await stream.next();
  await stream.next();
  service.cancel("test");
  await stream.next();
  expect(s.messages("test", 1).at(-1)?.status).toBe("cancelled");
});
it("validates snapshots, rejects corrupt files and exports only user tables", () => {
  run("/remember A");
  const path = s.save("backup");
  validateBackup(path);
  const json = JSON.parse(readFileSync(s.save("export"), "utf8"));
  expect(json.memories[0].text).toBe("A");
  run("/remember B");
  const copy = new Store(path);
  try {
    expect(copy.count("memories")).toBe(1);
  } finally {
    copy.close();
  }
  writeFileSync(path, "damaged");
  expect(() => validateBackup(path)).toThrow();
  expect(() => new Store(path)).toThrow();
  expect(s.count("memories")).toBe(2);
});
it("isolates databases, bounds writes and sanitizes failures", () => {
  s.max = 1;
  run("/remember A");
  expect(run("/remember B").error).toBe(true);
  const other = new Store();
  expect(other.count("memories")).toBe(0);
  other.close();
  s.close();
  expect(run("/memories").text).not.toContain(dir);
  expect(run("/memories").error).toBe(true);
});
it("clears only after confirmation and keeps separate backups", () => {
  s.history = true;
  s.begin("a", "sample");
  run("/remember hello");
  s.save("backup");
  const c = run("/history clear").challenge;
  expect(s.count("messages")).toBe(2);
  run("/confirm " + c);
  expect(s.count("memories")).toBe(1);
  run("/confirm " + run("/archive clear").challenge);
  expect(s.history).toBe(false);
  expect(s.count("memories")).toBe(0);
  expect(s.usage().backup).toBeGreaterThan(0);
});
it("keeps archive requests behind the same launch and origin checks", async () => {
  const { server } = makeApi({ token: "testing", store: s });
  await listen(server, 0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    const post = (
      body: unknown,
      token = "testing",
      origin = "http://127.0.0.1:5173",
    ) =>
      fetch("http://127.0.0.1:" + address.port + "/api/archive", {
        method: "POST",
        headers: {
          "x-launch": token,
          "x-jarvis": "local",
          origin,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
    expect((await post({ action: "memories" }, "bad")).status).toBe(403);
    expect(
      (await post({ action: "export" }, "testing", "https://example.invalid"))
        .status,
    ).toBe(403);
    expect((await post({ action: "messages", id: "?", page: -1 })).status).toBe(
      400,
    );
    expect(
      (await post({ action: "command", value: "/unknown", id: "1" })).status,
    ).toBe(400);
    expect((await post({ action: "memories" })).status).toBe(200);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
it("upgrades a v1 archive and preserves voice settings through reopening and backup", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { schema } = await import("./store.ts");
  const { archive } = await import("./archive.ts");
  const { defaults } = await import("../shared/voice.ts");
  const old = new DatabaseSync(join(dir, "old.sqlite"));
  old.exec(
    schema +
      "INSERT INTO preferences(name,value) VALUES('history',1); INSERT INTO tasks(text) VALUES('Keep');",
  );
  old.close();
  let db = new Store(join(dir, "old.sqlite"));
  const voice = (value?: unknown) =>
    archive(
      db,
      new Orchestrator(new Registry(), 5000, db),
      { action: "voice", value },
      signal,
    );
  try {
    expect(db.history).toBe(true);
    expect(db.count("tasks")).toBe(1);
    expect(voice()).toEqual(defaults);
    const custom = {
      ...defaults,
      auto: true,
      rate: 1.25,
      voice: "Microsoft Zira - English (United States)",
    };
    expect(() => voice({ ...custom, deviceId: "private" })).toThrow();
    voice(custom);
    db.close();
    db = new Store(join(dir, "old.sqlite"));
    expect(voice()).toEqual(custom);
    validateBackup(db.save("backup"));
    db.clear();
    expect(voice()).toEqual(defaults);
  } finally {
    db.close();
  }
});
