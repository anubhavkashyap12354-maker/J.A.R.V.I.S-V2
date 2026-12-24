import { copyFile, mkdir, access } from "node:fs/promises";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
const mode = process.argv[2];
if (
  !["dev", "build"].includes(mode) ||
  process.platform !== "win32" ||
  process.arch !== "x64" ||
  process.versions.node.split(".")[0] !== "24"
)
  throw Error("Use Windows x64 and Node 24");
const bin = "src-tauri/binaries";
await mkdir(bin, { recursive: true });
await mkdir(".cache", { recursive: true });
const cargo = join(homedir(), ".cargo", "bin");
process.env.PATH = cargo + ";" + process.env.PATH;
await access(join(cargo, "cargo.exe"));
await copyFile(
  process.execPath,
  join(bin, "jarvis-node-x86_64-pc-windows-msvc.exe"),
);
await copyFile(
  join(dirname(process.execPath), "LICENSE"),
  ".cache/runtime-license.txt",
);
const run = spawnSync(
  process.execPath,
  [
    "node_modules/@tauri-apps/cli/tauri.js",
    mode,
    ...(mode === "dev" ? ["--no-watch"] : []),
  ],
  { stdio: "inherit" },
);
process.exitCode = run.status ?? 1;
