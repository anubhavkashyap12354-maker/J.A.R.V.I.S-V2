import { Store } from "./store.ts";
import { archive } from "./archive.ts";
import { telemetry } from "./telemetry.ts";
import { route } from "./tools/router.ts";
import { createServer, type ServerResponse } from "node:http";
import { apiPort, host, webPort, deadline } from "./config.ts";
import { BadRequest, read, validate, clearId } from "./validation.ts";
import { Orchestrator } from "./orchestrator.ts";
import { Registry } from "./providers.ts";
import { demo } from "./demo.ts";
import pkg from "../package.json" with { type: "json" };

function json(res: ServerResponse, status: number, data: unknown) {
  if (res.writableEnded || res.destroyed) return;
  if (status >= 400) res.setHeader("Connection", "close");
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}
export function makeApi({
  registry = new Registry().register(demo),
  timeout = deadline,
  web = webPort,
  token = "",
  store = new Store(),
} = {}) {
  const snapshot = telemetry();
  const service = new Orchestrator(registry, timeout, store);
  const server = createServer(
    {
      headersTimeout: 5000,
      requestTimeout: 10000,
      connectionsCheckingInterval: 1000,
    },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      const h = req.headers;
      try {
        if (
          h.host !== host + ":" + req.socket.localPort ||
          h["x-jarvis"] !== "local" ||
          (token && h["x-launch"] !== token) ||
          ((req.method === "POST" || h.origin !== undefined) &&
            h.origin !== "http://" + host + ":" + web) ||
          (h["sec-fetch-site"] && h["sec-fetch-site"] !== "same-origin")
        )
          throw new BadRequest(403);
        const path = req.url;
        const get =
          path === "/api/telemetry" ||
          path === "/api/health" ||
          path === "/api/providers";
        if (
          !get &&
          path !== "/api/archive" &&
          path !== "/api/chat/stream" &&
          path !== "/api/chat/clear"
        )
          throw new BadRequest(404);
        if (req.method !== (get ? "GET" : "POST")) throw new BadRequest(405);
        if (get) {
          json(
            res,
            200,
            path === "/api/health"
              ? { available: true, version: pkg.version, status: "operational" }
              : path === "/api/telemetry"
                ? snapshot()
                : registry.list(),
          );
          return;
        }
        const body: unknown = await read(req);
        if (path === "/api/archive") {
          json(res, 200, archive(store, service, body, controller.signal));
          return;
        }
        if (path === "/api/chat/clear") {
          service.cancel(clearId(body));
          json(res, 200, { cleared: true });
          return;
        }
        const chat = validate(body);
        if (route(chat.context.at(-1)!.prompt))
          res.setHeader("X-Jarvis-Route", "tool");
        res.writeHead(200, {
          "Content-Type": "application/x-ndjson; charset=utf-8",
        });
        for await (const event of service.run(chat, controller.signal)) {
          if (res.destroyed) break;
          if (event.type === "tool" && event.result.id === "system") {
            const utilization = event.result.metrics?.find(
              ([key]) => key === "CPU utilization",
            );
            const current = snapshot().samples.at(-1);
            if (utilization && current !== undefined)
              utilization[1] = current + "% (sampled)";
          }
          res.write(JSON.stringify(event) + "\n");
        }
        res.end();
      } catch (error) {
        if (res.headersSent) {
          res.destroy();
          return;
        }
        json(res, error instanceof BadRequest ? error.status : 500, {
          error: "Request rejected",
        });
      }
    },
  );
  server.once("close", () => store.close());
  server.maxConnections = 32;
  server.setTimeout(20000);
  return { server, service };
}
export async function listen(
  server: ReturnType<typeof createServer>,
  port = apiPort,
) {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}
