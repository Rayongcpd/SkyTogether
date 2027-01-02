import { defineConfig, type Plugin } from "vite";
import { attachRoomServer } from "./server/rooms.mjs";

function mapConfigMiddleware(
  req: { url?: string; method?: string },
  res: { writeHead: (code: number, headers: Record<string, string>) => void; end: (body?: string) => void },
  next: () => void
): void {
  const pathname = (req.url ?? "").split("?")[0];
  if (pathname === "/api/map-config" && (req.method === "GET" || req.method === "HEAD")) {
    const payload = JSON.stringify({
      maptilerApiKey: String(process.env.MAPTILER_API_KEY || "").trim()
    });
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(req.method === "HEAD" ? undefined : payload);
    return;
  }
  next();
}

function skyTogetherWsPlugin(): Plugin {
  return {
    name: "skytogether-ws-rooms",
    configureServer(server) {
      server.middlewares.use(mapConfigMiddleware);
      if (server.httpServer) {
        attachRoomServer(server.httpServer);
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use(mapConfigMiddleware);
      if (server.httpServer) {
        attachRoomServer(server.httpServer);
      }
    }
  };
}

export default defineConfig({
  plugins: [skyTogetherWsPlugin()],
  server: {
    port: 5173,
    host: true
  },
  build: {
    target: "es2022",
    outDir: "dist",
    sourcemap: false
  }
});
