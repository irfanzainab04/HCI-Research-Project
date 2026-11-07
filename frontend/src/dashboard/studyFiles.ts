// Loads the study content files from /study at build time.
// Configs, descriptions and tasks are small and bundled eagerly; data files are
// loaded on demand. The answer key is deliberately NOT imported anywhere here.
import type { DashboardConfig, DashboardDescription, DataFile, Task } from "../types/study";

const configFiles = import.meta.glob<DashboardConfig>("../../../study/dashboards/*.config.json", {
  eager: true,
  import: "default",
});
const descriptionFiles = import.meta.glob<DashboardDescription>(
  "../../../study/descriptions/*.description.json",
  { eager: true, import: "default" },
);
const taskFiles = import.meta.glob<Task[]>("../../../study/tasks/*.tasks.json", {
  eager: true,
  import: "default",
});
const dataFiles = import.meta.glob<DataFile>("../../../study/data/*.json", { import: "default" });

function byId<T>(files: Record<string, T>, suffix: string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [path, value] of Object.entries(files)) {
    const name = path.split("/").pop()!;
    out[name.slice(0, -suffix.length)] = value;
  }
  return out;
}

const configs = byId(configFiles, ".config.json");
const descriptions = byId(descriptionFiles, ".description.json");
const tasks = byId(taskFiles, ".tasks.json");
const dataLoaders = byId(dataFiles, ".json");

/** Practice first, then the study dashboards in level order. */
export const DASHBOARD_IDS = ["practice", "low_a", "low_b", "med_a", "med_b", "high_a", "high_b"].filter(
  (id) => id in configs,
);

export function getConfig(id: string): DashboardConfig | undefined {
  return configs[id];
}

export function getDescription(id: string): DashboardDescription | undefined {
  return descriptions[id];
}

export function getTasks(id: string): Task[] {
  return tasks[id] ?? [];
}

export async function loadData(id: string): Promise<DataFile> {
  const loader = dataLoaders[id];
  if (!loader) throw new Error(`No data file for dashboard '${id}'`);
  return loader();
}
