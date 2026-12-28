import { useEffect, useState } from "react";
import type { ProjectsDataset } from "../types";
import { readable } from "./archive";
import { fetchDataset, loadArchive, takeArchive } from "./home";

async function read(url: string, signal: AbortSignal, version?: string) {
  if (url === "/api/projects") {
    const embedded = await takeArchive(document, signal, version);
    if (embedded) return embedded;
  }
  const response = await fetchDataset(window, url, signal);
  if (!response.ok) throw Error(String(response.status));
  const data: ProjectsDataset = await response.json();
  if (!readable(data)) throw Error("归档数据不完整");
  return data;
}
async function loadInitial(signal: AbortSignal) {
  try {
    return await read("/api/projects?mode=initial", signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return read("/data/initial.json", signal);
  }
}

function firstRequest(data?: ProjectsDataset) {
  // 首批 JSON 损坏时仍以本页版本为下限，避免另一次首批请求与内嵌全量竞争。
  const version = data?.updatedAt ?? globalThis.document?.querySelector<HTMLMetaElement>("#openlist-version")?.content;
  return { initial: !version, version };
}

export function useDataset(initial?: ProjectsDataset) {
  const [data, setData] = useState(initial);
  const [older, setOlder] = useState<ProjectsDataset>();
  const [failed, setFailed] = useState(false);
  const [request, start] = useState(() => firstRequest(data));
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setOlder(undefined);
    setLoading(true);
    let full = false;
    if (request.initial) {
      loadInitial(signal)
        .then(result => {
          if (!signal.aborted && !full) setData({ ...result, isPartial: true });
        })
        .catch(() => {});
    }
    loadArchive(url => read(url, signal, request.version), signal, request.version)
      .then(({ current, history }) => {
        if (signal.aborted) return;
        full = true;
        if (current) setData(current);
        if (history) {
          setOlder(history);
          setFailed(true);
        }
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
  const retry = () => start({ initial: !data, version: data?.updatedAt });
  function showOlder() {
    if (!older) return;
    setData(older);
    setFailed(false);
  }
  return { data, failed, loading, retry, older, showOlder };
}
