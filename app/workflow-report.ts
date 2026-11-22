"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flatten, type Workflow } from "./console-model";
import { useNamespaceBase } from "./workspace-api";

const kinds = {
  node: "Node",
  chain: "Chain",
  parallel: "Parallel",
  alternative: "Alternative",
  lifelong: "Lifelong",
} as const;

type ReportNode = {
  kind: keyof typeof kinds;
  path: number[];
  effect?: string;
  names?: string[];
  sourcePaths?: number[][];
  children: ReportNode[];
};
type Source = { file: string; md5: string | null };
type Report = {
  workflow: ReportNode;
  source?: ReportNode;
  hanging?: {
    hooks: string[];
    targets: { name: string; paths: number[][] }[];
  }[];
  diagnostics: string[];
  sources: Source[];
};
// current: LF-normalized MD5 of every handwritten module in the namespace now.
type Generated = { current?: Record<string, string> } & (
  { state: "missing" } | { state: "fresh" | "stale"; report: Report }
);

// A report still describes the source when every file it read is unchanged
// (md5 null: the file did not exist then and still does not).
function matches(report: Report, current?: Record<string, string>) {
  // A backend without `current` cannot tell; keep the preview as before.
  if (!current) return true;
  return report.sources.every(({ file, md5 }) =>
    md5 === null ? !(file in current) : current[file] === md5,
  );
}

// Recheck the cheap GET while the page is visible, so edits, generation and
// previews are reflected without a manual refresh.
const pollInterval = 3000;

export function fromReport(report: Report, snapshot?: Workflow): Workflow {
  const sourceBranches = new Map<string, string[]>();
  function collect(node: ReportNode, inherited: string[]) {
    const names = [
      ...inherited,
      ...(node.names ?? []).filter((n) => !n.endsWith(".AST.ast")),
    ];
    sourceBranches.set(JSON.stringify(node.path), names);
    node.children.forEach((child) => collect(child, names));
  }
  if (report.source) collect(report.source, []);
  const mounts = new Map<string, NonNullable<Workflow["hanging"]>>();
  for (const { hooks, targets } of report.hanging ?? []) {
    for (const { name, paths } of targets) {
      for (const key of new Set(paths.map((path) => JSON.stringify(path)))) {
        const labels = mounts.get(key) ?? [];
        for (const hook of hooks) labels.push({ hook, target: name });
        if (labels.length) mounts.set(key, labels);
      }
    }
  }
  const selectors = new Map(
    (snapshot ? flatten(snapshot) : [])
      .filter((n) => n.kind === "Alternative" && n.selector)
      .map((n) => [JSON.stringify(n.path), n.selector]),
  );
  function convert(node: ReportNode): Workflow {
    const key = JSON.stringify(node.path);
    return {
      kind: kinds[node.kind],
      path: node.path,
      effect: node.effect,
      branchNames: [
        ...new Set(
          (node.sourcePaths ?? [node.path]).flatMap(
            (path) => sourceBranches.get(JSON.stringify(path)) ?? [],
          ),
        ),
      ],
      selector: node.kind === "alternative" ? selectors.get(key) : undefined,
      hanging: mounts.get(key),
      children: node.children.map(convert),
    };
  }
  return convert(report.workflow);
}

async function read<T>(
  url: string,
  method: "GET" | "POST",
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(url, { method, signal, cache: "no-store" });
  if (!response.ok) {
    const message = response.headers
      .get("content-type")
      ?.includes("application/json")
      ? (await response.json()).detail
      : await response.text();
    throw Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

export function useWorkflowReport(namespace: string, revision: string, editing: boolean) {
  const base = useNamespaceBase();
  const request = useMemo(
    () => ({ namespace, revision, editing }),
    [namespace, revision, editing],
  );
  const [result, setResult] = useState<{
    request: typeof request;
    generated?: Generated;
    optimized?: Report;
    busy?: boolean;
    readError?: string;
    error?: string;
  } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const optimizing = useRef(false);
  const url = `${base}/${encodeURIComponent(namespace)}/workflow`;
  const current = result?.request === request ? result : undefined;
  const watchReport = !editing || !!current?.optimized;
  useEffect(() => {
    if (!namespace) return;
    const c = new AbortController();
    controller.current = c;
    optimizing.current = false;
    return () => c.abort();
  }, [request, namespace, url]);
  useEffect(() => {
    if (!namespace || !watchReport) return;
    const c = new AbortController();
    let polling = false;
    function check(first: boolean) {
      if (polling || (!first && document.visibilityState !== "visible")) return;
      polling = true;
      read<Generated>(url, "GET", c.signal)
        .then((generated) => {
          if (c.signal.aborted) return;
          setResult((prev) => {
            const kept = prev?.request === request ? prev : undefined;
            // An optimize result outlives a poll only while it matches the source.
            const optimized =
              kept?.optimized && matches(kept.optimized, generated.current)
                ? kept.optimized
                : undefined;
            if (kept && !kept.readError && kept.optimized === optimized &&
                JSON.stringify(kept.generated) === JSON.stringify(generated)) return kept;
            return {
              ...kept,
              request,
              generated,
              optimized,
              readError: undefined,
            };
          });
        })
        .catch((error) => {
          if (!c.signal.aborted && first)
            setResult((prev) => ({ ...(prev?.request === request ? prev : {}), request, readError: error.message }));
        })
        .finally(() => {
          polling = false;
        });
    }
    check(true);
    const timer = setInterval(() => check(false), pollInterval);
    const onFocus = () => check(false);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      c.abort();
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [request, namespace, url, watchReport]);

  async function optimize() {
    const signal = controller.current?.signal;
    if (!namespace || !signal || signal.aborted || optimizing.current)
      return;
    optimizing.current = true;
    const update = (change: { optimized?: Report; error?: string }) =>
      setResult((prev) =>
        prev?.request === request ? { ...prev, ...change, busy: false } : prev,
      );
    setResult((prev) => ({
      ...(prev?.request === request ? prev : {}), request, busy: true, error: undefined,
    }));
    try {
      const { report } = await read<{ report: Report }>(
        url + "/optimize",
        "POST",
        signal,
      );
      // A source edited while the SDK ran is caught by the next poll.
      if (!signal.aborted) update({ optimized: report });
    } catch (error) {
      if (!signal.aborted)
        update({
          error: String(error instanceof Error ? error.message : error),
        });
    } finally {
      if (!signal.aborted) optimizing.current = false;
    }
  }
  const generated = current?.generated;
  const report = current?.optimized ?? (generated?.state === "fresh" ? generated.report : undefined);
  const source = report
    ? report === current?.optimized
      ? "optimized"
      : "generated"
    : "snapshot";
  return {
    state: generated?.state,
    busy: current?.busy,
    error: current?.error ?? (!report ? current?.readError : undefined),
    optimize,
    closePreview: () => setResult((prev) => prev?.request === request
      ? { ...prev, optimized: undefined, error: undefined } : prev),
    report,
    source,
    // Changes whenever the displayed report changes, for remounting views.
    version: JSON.stringify([
      source,
      report?.sources.map((s) => s.md5) ?? null,
    ]),
  };
}
