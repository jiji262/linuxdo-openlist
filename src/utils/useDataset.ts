import { useEffect, useMemo, useState } from "react";
import type { ProjectsDataset } from "../types";
import { readable } from "./archive";
import { directoryFor, fetchDataset, indexedView, loadArchive, loadDetails, needsDetails, takeArchive } from "./home";
import type { Catalog } from "./searchIndex";

async function read(url: string, signal: AbortSignal) {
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

function loadCurrent(signal: AbortSignal, version: string | undefined, onIndex: (data: Catalog) => void) {
  return loadArchive(async url => {
    if (url === "/api/projects") {
      const embedded = await takeArchive(document, signal, { version, onIndex });
      if (embedded) return embedded;
    }
    return read(url, signal);
  }, signal, version);
}

function useCatalog(initial?: ProjectsDataset) {
  const [data, setData] = useState<Catalog | undefined>(initial);
  const [directory, setDirectory] = useState<Catalog>();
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
    loadCurrent(signal, request.version, setDirectory)
      .then(({ current, history }) => {
        if (signal.aborted) return;
        full = true;
        if (current) {
          setDirectory(undefined);
          setData(current);
        }
        if (history) {
          setOlder(history);
          setFailed(true);
        }
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request]);
  function showOlder() {
    if (!older) return;
    setDirectory(undefined);
    setData(older);
    setFailed(false);
  }
  return { data, directory, failed, loading, start, older, setData, showOlder };
}

function useDetails(data: Catalog | undefined, needed: boolean, replace: (next: ProjectsDataset) => void) {
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    setFailed(false);
    if (!needed || !data) return;
    const controller = new AbortController();
    const { signal } = controller;
    loadDetails(data, signal)
      .then(full => { if (!signal.aborted) replace(full); })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [data, needed, attempt, replace]);
  return needed ? { failed, retry: () => retry(n => n + 1) } : undefined;
}

export function useDataset(initial: ProjectsDataset | undefined, url: URL) {
  const { data: raw, directory, failed, loading, start, older, setData, showOlder } = useCatalog(initial);
  // 切换到需要完整摘要的页面时，已选项目仍应从整个目录解析。
  const current = directory ?? raw;
  const choices = useMemo(() => current && indexedView(current, initial), [current, initial]);
  const data = choices?.stage === "directory" ? directoryFor(choices, url) ?? raw : choices;
  const details = useDetails(data, needsDetails(data, url.pathname, initial), setData);
  // 重试在线归档时让当前快照继续可用，避免列表和选中项跳回首批。
  const retry = () => start({ initial: !data, version: data?.updatedAt });
  useEffect(() => {
    if (!data || data.isPartial || data.stage) return;
    const mark = "openlist:archive-ready";
    if (!performance.getEntriesByName(mark, "mark").length) performance.mark(mark);
  }, [data]);
  return { data, choices, failed, loading, retry, older, showOlder, details };
}
