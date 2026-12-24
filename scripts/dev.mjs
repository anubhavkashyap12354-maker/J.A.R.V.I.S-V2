import { start } from "./local.mjs";
const mode = process.argv[2] ?? "both";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
let pairing;
if (mode === "api") pairing = randomUUID();
if (mode === "web") {
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try {
    pairing = (await io.question("API debug pairing code: ")).trim();
  } finally {
    io.close();
  }
}
const app = await start(mode, undefined, undefined, pairing);
if (mode === "api")
  process.stdout.write("Temporary local debug pairing code: " + pairing + "\n");
console.log(
  mode === "api"
    ? "API http://127.0.0.1:5175"
    : "Mission Control http://127.0.0.1:5173/",
);
for (const sig of ["SIGINT", "SIGTERM"])
  process.once(sig, async () => {
    await app.close();
    process.exit(0);
  });
