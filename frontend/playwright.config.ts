import { defineConfig } from "@playwright/test";

// Python inside backend/.venv (path differs between Windows and Mac/Linux).
const venvPython =
  process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python";

// Dedicated ports and log folder, so tests never touch a running dev server or real logs.
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 2,
  use: { baseURL: "http://127.0.0.1:5183", viewport: { width: 1920, height: 1080 } },
  webServer: [
    {
      command: "npm run dev -- --port 5183",
      url: "http://127.0.0.1:5183",
      env: { API_PROXY_TARGET: "http://127.0.0.1:8775" },
    },
    {
      command: `${venvPython} -m uvicorn app.main:app --port 8775`,
      cwd: "../backend",
      url: "http://127.0.0.1:8775/api/health",
      env: { LOG_DIR: "../logs/e2e", ASSISTANT_BACKEND: "stub", DRIVE_UPLOADS: "off" }, // tests never call a real model or Drive
    },
    {
      // Paired with the backend that outage.spec.ts starts and kills itself.
      command: "npm run dev -- --port 5184",
      url: "http://127.0.0.1:5184",
      env: { API_PROXY_TARGET: "http://127.0.0.1:8776" },
    },
  ],
});
