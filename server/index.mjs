import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attachRoomServer } from "./rooms.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "..", "dist");
const PORT = Number(process.env.PORT || 3000);
const MAPTILER_API_KEY = String(process.env.MAPTILER_API_KEY || "").trim();
const mapConfigPayload = JSON.stringify({ maptilerApiKey: MAPTILER_API_KEY });

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const isAsset = filePath.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": isAsset ? "public, max-age=31536000, immutable" : "no-cache"
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health" && (req.method === "GET" || req.method === "HEAD")) {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    if (req.method === "HEAD") {
      res.end();
    } else {
      res.end(serverHealthPayload);
    }
    return;
  }

  if (url.pathname === "/api/map-config" && (req.method === "GET" || req.method === "HEAD")) {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    if (req.method === "HEAD") {
      res.end();
    } else {
      res.end(mapConfigPayload);
    }
    return;
  }

  let safePath = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
  if (safePath === "/" || safePath === "") safePath = "/index.html";

  const candidate = path.join(DIST_DIR, safePath);
  if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    sendFile(res, candidate);
    return;
  }

  const fallback = path.join(DIST_DIR, "index.html");
  if (fs.existsSync(fallback)) {
    sendFile(res, fallback);
  } else {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Build output not found. Run `npm run build` first.");
  }
});

const { hasSupabase, closeAllConnections } = attachRoomServer(server);

const serverHealthPayload = JSON.stringify({
  ok: true,
  persistence: hasSupabase ? "supabase" : "local"
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SkyTogether server running at http://0.0.0.0:${PORT}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, closing SkyTogether server...`);
  closeAllConnections();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
