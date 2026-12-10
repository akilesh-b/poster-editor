import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const engine = "http://127.0.0.1:8765";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  build: { assetsInlineLimit: 0 },
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    fs: { allow: ["../.."] }, // shared schemas in packages/contracts
    proxy: { "/api": engine, "/health": engine },
  },
});
