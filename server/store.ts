import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { dirname, join, isAbsolute } from "node:path";
import {
  mkdirSync,
  statSync,
  renameSync,
  rmSync,
  existsSync,
  writeFileSync,
  realpathSync,
} from "node:fs";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";

export const dataDir = () =>
  process.env.JARVIS_DATA_DIR ||
  join(
    process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"),
    "JARVIS-V2",
    "data",
  );
export function production() {
  const dir = dataDir();
  if (!isAbsolute(dir))
    throw Error("Absolute application data directory required");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = realpathSync(dir);
  for (let p = path; ; p = dirname(p)) {
    if (existsSync(join(p, ".git")))
      throw Error("Storage inside a repository is disabled");
    if (p === dirname(p)) break;
  }
  return new Store(join(path, "archive.sqlite"));
}
export function safe(s: string, max = 1000) {
  return (
    typeof s === "string" &&
    !!s.trim() &&
    s.length <= max &&
    Array.from(s).every(
      (c) =>
        c === "\n" ||
        c === "\t" ||
        (c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127),
    ) &&
    !/\b(?:pass(?:word|phrase|wd)|pwd|secret|bearer|(?:api|private|access)[ _-]?key|(?:access|refresh|auth|session)?[ _-]?token|credentials?|pin|otp|seed phrase|authorization|cookie|cvv|security code|login|connection string|client[ _-]?secret)\b|(?:sk-|gh[pousr]_|github_pat_|AKIA|eyJ)[\w.-]{8,}|[\w+-]+:\/\/[^\s]+@|\b(?:\d[ -]?){13,19}\b|[A-Za-z0-9_-]{36,}/i.test(
      s,
    )
  );
}
function setting(key: string, fallback: number, max: number) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw Error("Invalid storage limit");
  return value;
}
const stamps =
  "created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP";
export const schema = `
CREATE TABLE conversations(id TEXT PRIMARY KEY NOT NULL,title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80),${stamps});
CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT,conversation TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,role TEXT NOT NULL CHECK(role IN ('user','assistant')),text TEXT NOT NULL CHECK(length(text)<=4000),status TEXT NOT NULL CHECK(status IN ('pending','completed','cancelled','interrupted','failed')),${stamps});
CREATE INDEX thread ON messages(conversation,id);
CREATE INDEX recent ON conversations(updated);
CREATE TABLE tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 120),done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0,1)),${stamps});
CREATE TABLE notes(id INTEGER PRIMARY KEY AUTOINCREMENT,text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 1000),${stamps});
CREATE TABLE memories(id INTEGER PRIMARY KEY AUTOINCREMENT,text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 1000),normalized TEXT UNIQUE NOT NULL, category TEXT NOT NULL DEFAULT '' CHECK(length(category)<=40),tags TEXT NOT NULL DEFAULT '' CHECK(length(tags)<=100),${stamps});
CREATE INDEX categories ON memories(category);
CREATE TABLE preferences(name TEXT PRIMARY KEY NOT NULL,value INTEGER NOT NULL CHECK(value IN(0,1)),${stamps});
PRAGMA user_version=1;`;
const migration2 = `
ALTER TABLE preferences RENAME TO old_preferences;
CREATE TABLE preferences(name TEXT PRIMARY KEY NOT NULL,value ANY NOT NULL CHECK((name='history' AND value IN (0,1)) OR (name='voice' AND typeof(value)='text' AND length(value)<=1024)),${stamps}) STRICT;
INSERT INTO preferences SELECT * FROM old_preferences;
DROP TABLE old_preferences;
PRAGMA user_version=2;`;
const tables = [
  "memories",
  "tasks",
  "notes",
  "conversations",
  "messages",
  "preferences",
] as const;
function check(db: DatabaseSync, version = 2) {
  if (
    db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
    db.prepare("PRAGMA foreign_key_check").get() ||
    db.prepare("PRAGMA user_version").get()?.user_version !== version
  )
    throw Error("Invalid archive");
  const reference = new DatabaseSync(":memory:");
  try {
    reference.exec(schema);
    if (version === 2) reference.exec(migration2);
    const definitions = (conn: DatabaseSync) =>
      conn
        .prepare(
          "SELECT name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all();
    if (
      JSON.stringify(definitions(reference)) !== JSON.stringify(definitions(db))
    )
      throw Error("Archive schema mismatch");
  } finally {
    reference.close();
  }
}
export function validateBackup(path: string) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("PRAGMA trusted_schema=OFF");
    check(db);
  } finally {
    db.close();
  }
}
export type Kind = "tasks" | "notes" | "memories";
export class Store {
  db: DatabaseSync;
  file: string;
  fts = false;
  max = setting("JARVIS_RECORDS", 2000, 10000);
  items = setting("JARVIS_ITEMS", 20, 20);
  mib = setting("JARVIS_DB_MIB", 64, 256);
  constructor(file = ":memory:", fts = true) {
    this.file = file;
    this.db = new DatabaseSync(file, { timeout: 2000 });
    try {
      this.db.exec(
        "PRAGMA trusted_schema=OFF; PRAGMA locking_mode=EXCLUSIVE; PRAGMA temp_store=MEMORY; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL;",
      );
      const pages = Math.floor(
        (this.mib * 1048576) / Number(this.one("PRAGMA page_size")?.page_size),
      );
      this.db.exec("PRAGMA max_page_count=" + pages);
      if (Number(this.one("PRAGMA page_count")?.page_count) > pages)
        throw Error("Archive exceeds configured limit");
      if (!this.one("PRAGMA user_version")?.user_version) {
        if (this.one("SELECT 1 FROM sqlite_master LIMIT 1"))
          throw Error("Unknown archive");
        this.tx(() => this.db.exec(schema));
      }
      if (this.one("PRAGMA user_version")?.user_version === 1) {
        check(this.db, 1);
        this.tx(() => {
          this.db.exec(migration2);
          check(this.db);
        });
      } else check(this.db);
      this.fts =
        fts &&
        !!this.one("SELECT sqlite_compileoption_used('ENABLE_FTS5') AS ok")?.ok;
      if (this.fts)
        this.db.exec(`
 CREATE VIRTUAL TABLE temp.search USING fts5(text,category,tags);
 INSERT INTO temp.search(rowid,text,category,tags) SELECT id,text,category,tags FROM memories;
 CREATE TEMP TRIGGER index_new AFTER INSERT ON main.memories BEGIN
 INSERT INTO search(rowid,text,category,tags) VALUES(new.id,new.text,new.category,new.tags); END;
 CREATE TEMP TRIGGER index_edit AFTER UPDATE ON main.memories BEGIN
 UPDATE search SET text=new.text,category=new.category,tags=new.tags WHERE rowid=old.id; END;
 CREATE TEMP TRIGGER index_remove AFTER DELETE ON main.memories BEGIN
 DELETE FROM search WHERE rowid=old.id; END;
 `);
      this.run(
        "UPDATE messages SET status='interrupted',updated=CURRENT_TIMESTAMP WHERE status='pending'",
      );
    } catch (e) {
      this.close();
      throw e;
    }
  }
  close() {
    if (this.db.isOpen) this.db.close();
  }
  tx<T>(fn: () => T) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw e;
    }
  }
  one(sql: string, ...a: SQLInputValue[]) {
    return this.db.prepare(sql).get(...a);
  }
  all(sql: string, ...a: SQLInputValue[]) {
    return this.db.prepare(sql).all(...a);
  }
  run(sql: string, ...a: SQLInputValue[]) {
    return this.db.prepare(sql).run(...a);
  }
  count(t: (typeof tables)[number]) {
    return Number(this.one("SELECT count(*) n FROM " + t)?.n);
  }
  get history() {
    return (
      this.one("SELECT value FROM preferences WHERE name='history'")?.value ===
      1
    );
  }
  set history(on: boolean) {
    this.run(
      "INSERT INTO preferences(name,value) VALUES('history',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated=CURRENT_TIMESTAMP",
      Number(on),
    );
  }
  add(kind: Kind, text: string) {
    if (
      !safe(text, kind === "tasks" ? 120 : 1000) ||
      this.count(kind) >= (kind === "memories" ? this.max : this.items)
    )
      throw Error("Invalid or full");
    return Number(
      this.run(
        "INSERT INTO " +
          kind +
          "(text" +
          (kind === "memories" ? ",normalized" : "") +
          ") VALUES(?" +
          (kind === "memories" ? ",?" : "") +
          ")",
        text,
        ...(kind === "memories" ? [this.normalize(text)] : []),
      ).lastInsertRowid,
    );
  }
  normalize(text: string) {
    return text.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  }
  edit(kind: Kind, id: number, text: string) {
    if (
      !safe(text, kind === "tasks" ? 120 : 1000) ||
      (kind === "tasks" && text.includes("\n"))
    )
      throw Error();
    return this.run(
      "UPDATE " +
        kind +
        " SET text=?,updated=CURRENT_TIMESTAMP" +
        (kind === "memories" ? ",normalized=?" : "") +
        " WHERE id=?",
      text,
      ...(kind === "memories" ? [this.normalize(text)] : []),
      id,
    ).changes;
  }
  search(q = "", page = 1, size = 10) {
    const words = q.match(/[\p{L}\p{N}]+/gu);
    const args = [size, (page - 1) * size];
    if (this.fts && words) {
      return this.all(
        "SELECT m.* FROM search JOIN memories m ON m.id=search.rowid WHERE search MATCH ? ORDER BY rank,m.id DESC LIMIT ? OFFSET ?",
        words.map((w) => '"' + w + '"*').join(" AND "),
        ...args,
      );
    }
    const terms = words ?? [q];
    return this.all(
      "SELECT * FROM memories WHERE " +
        terms
          .map(() => "instr(lower(text||' '||category||' '||tags),lower(?))>0")
          .join(" AND ") +
        " ORDER BY id DESC LIMIT ? OFFSET ?",
      ...terms,
      ...args,
    );
  }
  begin(id: string, prompt: string) {
    if (!this.history || !safe(prompt, 4000)) return;
    return this.tx(() => {
      if (this.count("messages") + 2 > this.max) throw Error("History full");
      this.run(
        "INSERT INTO conversations(id,title) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET updated=CURRENT_TIMESTAMP",
        id,
        prompt.trim().slice(0, 80),
      );
      this.run(
        "INSERT INTO messages(conversation,role,text,status) VALUES(?,'user',?,'completed')",
        id,
        prompt,
      );
      return this.run(
        "INSERT INTO messages(conversation,role,text,status) VALUES(?,'assistant','','pending')",
        id,
      ).lastInsertRowid;
    });
  }
  finish(id: number | bigint, answer: string, status: string) {
    this.run(
      "UPDATE messages SET text=?,status=?,updated=CURRENT_TIMESTAMP WHERE id=? AND status='pending'",
      safe(answer, 4000) ? answer : "",
      status,
      id,
    );
  }
  messages(id: string, page: number) {
    return this.all(
      "SELECT id,role,text,status,created FROM messages WHERE conversation=? ORDER BY id DESC LIMIT 20 OFFSET ?",
      id,
      (page - 1) * 20,
    ).reverse();
  }
  clear() {
    this.tx(() => {
      for (const t of tables) this.db.exec("DELETE FROM " + t);
    });
  }
  path(type: string) {
    return join(dirname(this.file), "jarvis-" + type);
  }
  size(path: string) {
    return existsSync(path) ? statSync(path).size : 0;
  }
  usage() {
    return {
      bytes: this.size(this.file),
      backup: this.size(this.path("backup.sqlite")),
      json: this.size(this.path("export.json")),
      mib: this.mib,
      history: this.history,
      fts: this.fts,
      limit: this.max,
      items: this.items,
    };
  }
  save(type: "backup" | "export") {
    if (this.file === ":memory:") throw Error();
    const target = this.path(
      type === "backup" ? "backup.sqlite" : "export.json",
    );
    const temp = target + "." + randomUUID() + ".tmp";
    try {
      if (type === "backup") {
        this.db.prepare("VACUUM INTO ?").run(temp);
        validateBackup(temp);
      } else {
        const json = this.tx(() =>
          JSON.stringify({
            version: 2,
            ...Object.fromEntries(
              tables.map((t) => [t, this.all("SELECT * FROM " + t)]),
            ),
          }),
        );
        if (Buffer.byteLength(json) > this.mib * 2097152) throw Error();
        writeFileSync(temp, json, { flag: "wx", mode: 0o600 });
      }
      renameSync(temp, target);
      return target;
    } finally {
      rmSync(temp, { force: true });
    }
  }
}
