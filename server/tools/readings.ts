import * as os from "node:os";
export function system() {
  const cores = os.cpus();
  const total = os.totalmem(),
    free = os.freemem(),
    uptime = os.uptime();
  const gib = (bytes: number) =>
    Number.isFinite(bytes) && bytes >= 0
      ? (bytes / 2 ** 30).toFixed(2) + " GiB"
      : "Unavailable";
  return [
    ["CPU", cores[0]?.model.trim() || "Unavailable"],
    ["Logical processors", String(cores.length || "Unavailable")],
    ["CPU utilization", "Unavailable (no sampling)"],
    ["Total memory", total ? gib(total) : "Unavailable"],
    ["Available memory", gib(free)],
    [
      "Memory used",
      total > 0 && free >= 0 && free <= total
        ? ((1 - free / total) * 100).toFixed(1) + "%"
        : "Unavailable",
    ],
    ["Operating system", [os.version(), os.release(), os.arch()].join(" ")],
    [
      "Uptime",
      Number.isFinite(uptime)
        ? Math.floor(uptime / 86400) +
          "d " +
          Math.floor((uptime / 3600) % 24) +
          "h " +
          Math.floor((uptime / 60) % 60) +
          "m"
        : "Unavailable",
    ],
  ] as [string, string][];
}
export function clock(arg: string) {
  const date = new Date();
  const match = /^([+-]?\d{1,4})(?:\s+days?)?$/i.exec(arg);
  if (match) date.setDate(date.getDate() + Number(match[1]));
  return [
    date.toLocaleDateString("en-US", { dateStyle: "full" }),
    date.toLocaleTimeString("en-US", { timeStyle: "medium" }),
    Intl.DateTimeFormat().resolvedOptions().timeZone || "Time zone unavailable",
  ].join(" · ");
}
