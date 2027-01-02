import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { startPage, yamlFiles } from "../ui/yaml";

// In development the relay is reached through Vite at /relay, as Caddy does in Docker.
const relay = process.env.LETSDUBIT_RELAY_UPSTREAM ?? "ws://localhost:7777";

export default defineConfig({
  plugins: [react(), yamlFiles(), startPage()],
  server: {
    port: 5173,
    proxy: { "/relay": { target: relay, ws: true, rewrite: (p) => p.replace(/^\/relay/, "") } },
  },
});
