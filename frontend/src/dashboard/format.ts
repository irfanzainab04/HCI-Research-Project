import type { ValueFormat } from "../types/study";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-04" -> "Apr" */
export function monthLabel(value: string): string {
  const m = Number(value.split("-")[1]);
  return MONTHS[m - 1] ?? value;
}

export function formatCategory(value: string, xFormat?: "month" | null): string {
  return xFormat === "month" ? monthLabel(value) : value;
}

export function formatValue(value: number | string | null | undefined, format: ValueFormat | null | undefined = "integer"): string {
  if (value === null || value === undefined || value === "") return "–";
  if (typeof value === "string") return value;
  switch (format) {
    case "currency":
      return "$" + Math.round(value).toLocaleString("en-US");
    case "currency2":
      return "$" + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "decimal1":
      return value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    case "hours":
      return value.toLocaleString("en-US", { maximumFractionDigits: 1 }) + " h";
    case "integer":
    default:
      return Math.round(value).toLocaleString("en-US");
  }
}
