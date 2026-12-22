import { defineConfig, type Plugin } from "vite";
import { attachRoomServer } from "./server/rooms.mjs";

function skyTogetherWsPlugin(): Plugin {
  return {
    name: "skytogether-ws-rooms",
    configureServer(server) {
      if (server.httpServer) {
        attachRoomServer(server.httpServer);
      }
    },
    configurePreviewServer(server) {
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
