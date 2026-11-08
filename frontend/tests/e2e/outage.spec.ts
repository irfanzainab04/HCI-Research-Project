// Plan acceptance: killing the backend for 10 s during a session loses no events.
import { expect, test } from "@playwright/test";
import { execSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig, readLog } from "./helpers";

const PORT = 8776;
const backendDir = path.resolve(process.cwd(), "../backend");
const python = path.join(backendDir, process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python");

function startBackend(logDir: string): ChildProcess {
  return spawn(python, ["-m", "uvicorn", "app.main:app", "--port", String(PORT)], {
    cwd: backendDir,
    env: { ...process.env, LOG_DIR: logDir },
    stdio: "ignore",
  });
}

function kill(p: ChildProcess) {
  if (process.platform === "win32") execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: "ignore" });
  else p.kill("SIGKILL");
}

async function waitForHealth() {
  await expect.poll(async () => {
    try {
      return (await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok;
    } catch {
      return false;
    }
  }, { timeout: 30_000 }).toBe(true);
}

test("no events are lost while the backend is down for 10 s", async ({ page }) => {
  test.setTimeout(90_000);
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), "study-outage-"));
  let backend = startBackend(logDir);
  try {
    await waitForHealth();
    await page.goto("http://127.0.0.1:5184/");
    await page.getByTestId("participant-code").fill("P06");
    await page.getByTestId("start-session").click();
    await page.getByTestId("consent-continue").click();
    await expect(page.getByTestId("task-panel")).toBeVisible();
    await expect.poll(() => readLog("P06", logDir).some((e) => e.event === "task_start")).toBe(true);

    kill(backend);
    const filter = page.getByTestId(`filter-${loadConfig("practice").filters[0].id}`);
    const count = await filter.locator("option").count();
    const during: string[] = [];
    for (let i = 0; i < 5; i++) {
      await filter.selectOption({ index: 1 + (i % (count - 1)) });
      during.push(await filter.inputValue());
      await page.waitForTimeout(2000);
    }

    backend = startBackend(logDir);
    await waitForHealth();
    await expect.poll(() => readLog("P06", logDir).filter((e) => e.event === "filter_change").length, { timeout: 15_000 }).toBe(5);

    const log = readLog("P06", logDir);
    expect(log.filter((e) => e.event === "filter_change").map((e) => e.data.value)).toEqual(during);
    expect(new Set(log.map((e) => JSON.stringify(e))).size).toBe(log.length); // no duplicates
  } finally {
    kill(backend);
    fs.rmSync(logDir, { recursive: true, force: true });
  }
});
