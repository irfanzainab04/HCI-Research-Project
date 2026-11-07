import { defineConfig } from "@playwright/test";

// Python inside backend/.venv (path differs between Windows and Mac/Linux).
const venvPython =
  process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python";

// Starts both servers before the end-to-end tests run.
export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL: "http://127.0.0.1:5173", viewport: { width: 1920, height: 1080 } },
  webServer: [
    {
      command: "npm run dev",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
    },
    {
      command: `${venvPython} -m uvicorn app.main:app --port 8765`,
      cwd: "../backend",
      url: "http://127.0.0.1:8765/api/health",
      reuseExistingServer: true,
    },
  ],
});
