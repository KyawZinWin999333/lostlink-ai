import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  plugins:
    mode === "desk"
      ? [
          {
            name: "lostlink-local-desk",
            async configureServer(server) {
              const { api } = await import("./server/api.js");
              const { localDb } = await import("./server/local-db.mjs");
              const db = localDb(".lostlink-demo.sqlite");
              server.httpServer?.once("close", () => db.close());
              server.middlewares.use(async (req, res, next) => {
                if (!req.url?.startsWith("/api/")) return next();
                try {
                  const base = "http://" + req.headers.host;
                  const chunks = [];
                  let length = 0;
                  for await (const buf of req) {
                    length += buf.length;
                    if (length > 650000) {
                      res.statusCode = 413;
                      res.end();
                      return;
                    }
                    chunks.push(buf);
                  }
                  const headers = new Headers();
                  if (req.headers["content-type"])
                    headers.set("Content-Type", req.headers["content-type"]);
                  if (req.headers.origin)
                    headers.set("Origin", req.headers.origin);
                  const request = new Request(new URL(req.url, base), {
                    method: req.method,
                    headers,
                    body: chunks.length ? Buffer.concat(chunks) : undefined,
                  });
                  const out = await api(request, db, "local-demo");
                  res.writeHead(out.status, Object.fromEntries(out.headers));
                  res.end(Buffer.from(await out.arrayBuffer()));
                } catch (error) {
                  next(error);
                }
              });
            },
          },
        ]
      : [],
}));
