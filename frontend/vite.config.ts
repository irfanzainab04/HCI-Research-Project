/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    // Bind to IPv4 explicitly; on Windows "localhost" may resolve to IPv6 only.
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    // The study content files live in ../study (outside the frontend folder).
    fs: { allow: [".."] },
    // Forward /api calls to the FastAPI backend so the browser never talks to the LLM directly.
    proxy: {
      "/api": process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8765",
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
