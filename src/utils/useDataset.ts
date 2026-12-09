import { useEffect, useState } from "react";
import type { ProjectsDataset } from "../types";

async function read(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error(String(response.status));
  const data: ProjectsDataset = await response.json();
  if (!Array.isArray(data.items) || !Array.isArray(data.stats?.monthlyCounts)) {
    throw Error("归档数据不完整");
  }
  return data;
}
async function load(initial: boolean, signal: AbortSignal) {
  try {
    return await read(initial ? "/api/projects?mode=initial" : "/api/projects", signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return read(initial ? "/data/initial.json" : "/data/projects.json", signal);
  }
}

export function useDataset() {
  const [data, setData] = useState<ProjectsDataset>();
  const [failed, setFailed] = useState(false);
  const [version, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    let full = false;
    load(true, signal)
      .then((result) => {
        if (!signal.aborted && !full) setData({ ...result, isPartial: true });
      })
      .catch(() => {});
    load(false, signal)
      .then((result) => {
        full = true;
        if (!signal.aborted) setData(result);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [version]);
  return { data, failed, retry: () => retry((i) => i + 1) };
}
