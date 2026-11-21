"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flatten, type Workflow } from "./console-model";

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
  children: ReportNode[];
};
type Report = { workflow: ReportNode; diagnostics: string[] };
type Generated =
  { state: "missing" } | { state: "fresh" | "stale"; report: Report };

export function fromReport(root: ReportNode, snapshot?: Workflow): Workflow {
  const selectors = new Map(
    (snapshot ? flatten(snapshot) : [])
      .filter((n) => n.kind === "Alternative" && n.selector)
      .map((n) => [JSON.stringify(n.path), n.selector]),
  );
  function convert(node: ReportNode): Workflow {
    return {
      kind: kinds[node.kind],
      path: node.path,
      effect: node.effect,
      selector:
        node.kind === "alternative"
          ? selectors.get(JSON.stringify(node.path))
          : undefined,
      children: node.children.map(convert),
    };
  }
  return convert(root);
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

export function useWorkflowReport(namespace: string, revision: string) {
  const request = useMemo(
    () => ({ namespace, revision }),
    [namespace, revision],
  );
  const [result, setResult] = useState<{
    request: typeof request;
    generated?: Generated;
    optimized?: Report;
    busy?: boolean;
    error?: string;
  } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const optimizing = useRef(false);
  const url = `/api/v1/console/namespaces/${encodeURIComponent(namespace)}/workflow`;
  useEffect(() => {
    if (!namespace) return;
    const c = new AbortController();
    controller.current = c;
    optimizing.current = false;
    read<Generated>(url, "GET", c.signal)
      .then((generated) => {
        if (!c.signal.aborted) setResult({ request, generated });
      })
      .catch((error) => {
        if (!c.signal.aborted) setResult({ request, error: error.message });
      });
    return () => c.abort();
  }, [request, namespace, url]);

  const current = result?.request === request ? result : undefined;
  async function optimize() {
    const signal = controller.current?.signal;
    if (!current?.generated || !signal || signal.aborted || optimizing.current)
      return;
    optimizing.current = true;
    setResult({ request, generated: current.generated, busy: true });
    try {
      const { report } = await read<{ report: Report }>(
        url + "/optimize",
        "POST",
        signal,
      );
      if (!signal.aborted)
        setResult({ request, generated: current.generated, optimized: report });
    } catch (error) {
      if (!signal.aborted)
        setResult({
          request,
          generated: current.generated,
          error: String(error instanceof Error ? error.message : error),
        });
    } finally {
      if (!signal.aborted) optimizing.current = false;
    }
  }
  const generated = current?.generated;
  return {
    state: generated?.state,
    busy: current?.busy,
    error: current?.error,
    optimize,
    report:
      current?.optimized ??
      (generated?.state === "fresh" ? generated.report : undefined),
    source: current?.optimized
      ? "optimized"
      : generated?.state === "fresh"
        ? "generated"
        : "snapshot",
  };
}
