import { describe, expect, it } from "vitest";
import { checkHealth } from "./health";

const fakeFetch = (body: unknown, ok = true) =>
  (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

describe("checkHealth", () => {
  it("returns true when backend reports ok", async () => {
    expect(await checkHealth(fakeFetch({ status: "ok" }))).toBe(true);
  });

  it("returns false on HTTP error", async () => {
    expect(await checkHealth(fakeFetch({}, false))).toBe(false);
  });

  it("returns false when fetch throws", async () => {
    const failing = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await checkHealth(failing)).toBe(false);
  });
});
