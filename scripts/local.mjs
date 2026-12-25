import { production, Store } from "../server/store.ts";
import { createServer } from "vite";
import { randomUUID } from "node:crypto";
import { makeApi, listen } from "../server/api.ts";
import { host, apiPort, webPort } from "../server/config.ts";

export async function start(
  mode = "both",
  web = webPort,
  port = apiPort,
  pairing,
  database,
) {
  const token = mode === "both" ? randomUUID() : pairing;
  if (!token || !/^[0-9a-f-]{36}$/.test(token))
    throw Error("Debug pairing required");
  const create = () =>
    makeApi({
      web,
      token,
      store: mode === "web" || database ? new Store(database) : production(),
    });
  let api = create();
  let vite;
  async function stopApi() {
    if (!api.server.listening) return;
    await new Promise((resolve) => {
      api.server.close(resolve);
      api.server.closeAllConnections();
    });
  }
  async function close() {
    await stopApi();
    await vite?.close();
  }
  try {
    if (mode !== "web") await listen(api.server, port);
    if (mode !== "api") {
      vite = await createServer({
        plugins: [
          {
            name: "local-boundary",
            configureServer(server) {
              server.middlewares.use(async (req, res, next) => {
                if (!req.url.startsWith("/api/")) return next();
                if (
                  req.headers.host !== host + ":" + web ||
                  req.headers["x-jarvis"] !== "local"
                ) {
                  res.writeHead(403);
                  res.end();
                  return;
                }
                // A failed health probe is a normal disconnected state.
                if (
                  ["/api/health", "/api/telemetry"].includes(req.url) &&
                  req.method === "GET"
                ) {
                  if (
                    (req.headers.origin &&
                      req.headers.origin !== "http://" + host + ":" + web) ||
                    (req.headers["sec-fetch-site"] &&
                      req.headers["sec-fetch-site"] !== "same-origin")
                  ) {
                    res.writeHead(403);
                    res.end();
                    return;
                  }
                  try {
                    const probe = await fetch(
                      "http://" + host + ":" + port + req.url,
                      {
                        headers: { "x-launch": token, "x-jarvis": "local" },
                        signal: AbortSignal.timeout(1200),
                      },
                    );
                    if (probe.ok) {
                      const result = await probe.json();
                      res.writeHead(200, {
                        "content-type": "application/json",
                        "cache-control": "no-store",
                      });
                      res.end(JSON.stringify(result));
                      return;
                    }
                  } catch {
                    /* Offline is reported below. */
                  }
                  res.writeHead(200, {
                    "content-type": "application/json",
                    "cache-control": "no-store",
                  });
                  res.end('{"available":false}');
                  return;
                }
                next();
              });
            },
          },
        ],
        server: {
          host,
          port: web,
          strictPort: true,
          cors: false,
          proxy: {
            "/api": {
              target: "http://" + host + ":" + port,
              changeOrigin: true,
              configure(proxy) {
                proxy.on("proxyReq", (upstream, req, res) => {
                  upstream.setHeader("x-launch", token);
                  res.on("close", () => {
                    if (!res.writableFinished) upstream.destroy();
                  });
                });
              },
            },
          },
        },
      });
      await vite.listen();
    }
    return {
      close,
      stopApi,
      restart: () => {
        api = create();
        return listen(api.server, port);
      },
      get service() {
        return api.service;
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
