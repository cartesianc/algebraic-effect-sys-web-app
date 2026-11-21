"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Square, Terminal } from "lucide-react";
import { Button, IconButton } from "@mui/material";
import { useNamespaceBase } from "./workspace-api";

type Action = "compile" | "run";
type Result = {
  namespace: string;
  action: Action;
  status: string;
  text: string;
  running: boolean;
};
type CommandEvent =
  | { type: "stage" | "output" | "error"; text: string }
  | { type: "compiled" }
  | { type: "exit"; code: number };
const limit = 256 * 1024;
const actionName = { compile: "编译", run: "执行" };

export function useCommand(onCompiled: (namespace: string) => void) {
  const base = useNamespaceBase();
  const [result, setResult] = useState<Result | null>(null);
  const [open, setOpen] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );

  async function start(namespace: string, action: Action) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setOpen(true);
    setResult({ namespace, action, status: "准备中", text: "", running: true });
    function update(text: string, status?: string, finished = false) {
      if (current.current !== controller) return;
      setResult(
        (prev) =>
          prev && {
            ...prev,
            text: (prev.text + text).slice(-limit),
            status: status ?? prev.status,
            running: !finished,
          },
      );
    }
    try {
      const response = await fetch(
        `${base}/${encodeURIComponent(namespace)}/commands/${action}`,
        { method: "POST", signal: controller.signal },
      );
      if (!response.ok || !response.body) {
        const problem = await response.json().catch(() => ({}));
        throw new Error(
          typeof problem.detail === "string"
            ? problem.detail
            : `HTTP ${response.status}`,
        );
      }
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let tail = "",
        finished = false;
      while (!finished) {
        const { value, done } = await reader.read();
        if (done) throw new Error("输出连接已结束，未收到退出状态。");
        const lines = (tail + value).split("\n");
        tail = lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          const event: CommandEvent = JSON.parse(line);
          if (event.type === "compiled") onCompiled(namespace);
          if (event.type === "stage")
            update(`\n[ ${event.text} ]\n`, event.text + "中");
          if (event.type === "output") update(event.text);
          if (event.type === "error") throw new Error(event.text);
          if (event.type === "exit") {
            update("", `已退出 · ${event.code}`, true);
            finished = true;
          }
        }
      }
      reader.releaseLock();
    } catch (error) {
      if (controller.signal.aborted) update("", "已停止", true);
      else
        update(
          "\n" + (error instanceof Error ? error.message : String(error)),
          "出错",
          true,
        );
    } finally {
      if (current.current === controller) current.current = null;
    }
  }
  return { result, open, setOpen, start, stop: () => current.current?.abort() };
}

export function CommandOutput({
  result,
  stop,
  hide,
}: {
  result: Result;
  stop: () => void;
  hide: () => void;
}) {
  const log = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (log.current && follow.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [result.text]);
  return (
    <section className="command-output" aria-label="命令输出">
      <header>
        <Terminal size={15} />
        <strong>{result.namespace}</strong>
        <span>{actionName[result.action]}</span>
        <span role="status" className="command-status">
          {result.status}
        </span>
        {result.running && (
          <Button
            size="small"
            color="error"
            onClick={stop}
            startIcon={<Square size={12} />}
          >
            停止
          </Button>
        )}
        <IconButton size="small" aria-label="收起输出" onClick={hide}>
          <ChevronDown size={16} />
        </IconButton>
      </header>
      <pre
        tabIndex={0}
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 24;
        }}
      >
        {result.text.trimStart()}
      </pre>
    </section>
  );
}
