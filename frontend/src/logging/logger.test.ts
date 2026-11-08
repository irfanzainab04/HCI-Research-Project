import { beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "./logger";

const ok = () => Promise.resolve(new Response("{}", { status: 200 }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sentEvents = (f: any, call = 0) => JSON.parse(f.mock.calls[call][1].body).events;

beforeEach(() => localStorage.clear());

describe("Logger", () => {
  it("adds the schema envelope and context", async () => {
    const fetchMock = vi.fn(ok);
    vi.stubGlobal("fetch", fetchMock);
    const l = new Logger("P01", "guide");
    l.setContext({ dashboardId: "low_a", taskId: "low_a_t1" });
    l.log("reset", { source: "user" });
    await l.flush();
    const [e] = sentEvents(fetchMock);
    expect(e).toMatchObject({ participant: "P01", condition: "guide", dashboardId: "low_a", taskId: "low_a_t1", event: "reset", data: { source: "user" } });
    expect(e.ts).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(l.pendingCount).toBe(0);
  });

  it("keeps events during an outage and sends them in order afterwards", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("down"))));
    const l = new Logger("P01", "guide");
    l.log("reset", { n: 1 });
    await l.flush();
    l.log("reset", { n: 2 });
    await l.flush();
    expect(l.pendingCount).toBe(2);
    const up = vi.fn(ok);
    vi.stubGlobal("fetch", up);
    await l.flush();
    expect(sentEvents(up).map((e: { data: { n: number } }) => e.data.n)).toEqual([1, 2]);
    expect(l.pendingCount).toBe(0);
  });

  it("retries on a 5xx from the proxy", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("", { status: 502 }))));
    const l = new Logger("P01", "guide");
    l.log("reset");
    await l.flush();
    expect(l.pendingCount).toBe(1);
  });

  it("restores unsent events after a reload", () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("down"))));
    new Logger("P01", "guide").log("reset");
    expect(new Logger("P01", "guide").pendingCount).toBe(1);
    expect(new Logger("P02", "guide").pendingCount).toBe(0);
  });

  it("sets a rejected batch aside instead of blocking the queue", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("bad", { status: 422 }))));
    const l = new Logger("P01", "guide");
    l.log("reset");
    await l.flush();
    expect(l.pendingCount).toBe(0);
    expect(JSON.parse(localStorage.getItem("study.rejected.P01.main")!)).toHaveLength(1);
  });
});
