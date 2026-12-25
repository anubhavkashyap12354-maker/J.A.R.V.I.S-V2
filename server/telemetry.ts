import * as os from "node:os";
import { performance } from "node:perf_hooks";
function read() {
  const cores = os.cpus();
  const idle = cores.reduce((sum, c) => sum + c.times.idle, 0);
  const total = cores.reduce(
    (sum, c) => sum + Object.values(c.times).reduce((n, t) => n + t, 0),
    0,
  );
  return { idle, total, cores: cores.length, model: cores[0]?.model };
}
export function utilization(
  a: ReturnType<typeof read>,
  b: ReturnType<typeof read>,
) {
  const elapsed = b.total - a.total,
    idle = b.idle - a.idle;
  if (elapsed <= 0 || idle < 0 || idle > elapsed || a.cores !== b.cores)
    return null;
  return Math.round(1000 * (1 - idle / elapsed)) / 10;
}
export function telemetry() {
  let before = read(),
    at = performance.now();
  const samples: number[] = [];
  return () => {
    const now = performance.now();
    if (now - at >= 750) {
      const next = read(),
        value = utilization(before, next);
      if (now - at > 6000 || value === null) samples.length = 0;
      if (value !== null) samples.push(value);
      if (samples.length > 48) samples.shift();
      before = next;
      at = now;
    }
    return {
      model: before.model,
      cores: before.cores,
      samples,
      free: os.freemem(),
      total: os.totalmem(),
      uptime: os.uptime(),
    };
  };
}
