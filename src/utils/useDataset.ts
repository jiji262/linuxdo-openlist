import { useEffect, useState } from "react";
import type { ProjectsDataset } from "../types";
import { readable } from "./archive";

async function read(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error(String(response.status));
  const data: ProjectsDataset = await response.json();
  if (!readable(data)) throw Error("归档数据不完整");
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
  const [request, start] = useState({ initial: true });
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setLoading(true);
    let full = false;
    if (request.initial) {
      load(true, signal)
        .then(result => {
          if (!signal.aborted && !full) setData({ ...result, isPartial: true });
        })
        .catch(() => {});
    }
    load(false, signal)
      .then((result) => {
        full = true;
        if (!signal.aborted) setData(result);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [request]);
  // 重试在线归档时让当前快照继续可用，避免列表和选中项跳回首批。
  return { data, failed, loading, retry: () => start({ initial: !data || Boolean(data.isPartial) }) };
}
