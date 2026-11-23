import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { SemanticTokens } from "./handler-code";

export type Position = { line: number; character: number };
export type HlsRange = { start: Position; end: Position };
type Target = { file: string; range: HlsRange } | { path: string; line: number; preview: string };
type Diagnostic = { message: string; range: HlsRange; severity?: number };
type HoverText = string | { value: string };
type Reply =
  | { type: "ready" }
  | { type: "unavailable"; message: string; reason?: string }
  | { type: "diagnostics"; file: string; version?: number | null; items: Diagnostic[] }
  | ({ type: "tokens"; file: string; version: number } & SemanticTokens)
  | { type: "hover"; file: string; version: number; id: number; result?: { contents: HoverText | HoverText[] } }
  | { type: "definition"; file: string; version: number; id: number; result?: Target };
type Buffer = { text: string; version: number };
type Session = { ws: WebSocket; ready: boolean; buffers: Map<string, Buffer>; ids: { hover: number; definition: number } };
type Availability = { label: string; ready?: boolean; error?: string };

function sync(s: Session | null, file: string, text: string) {
  if (!s?.ready || s.ws.readyState !== WebSocket.OPEN || !file) return;
  const old = s.buffers.get(file);
  if (old?.text === text) return old;
  const buffer = { text, version: (old?.version ?? 0) + 1 };
  s.buffers.set(file, buffer);
  s.ws.send(JSON.stringify({ type: "sync", file, ...buffer }));
  return buffer;
}

export function useEditorHls(url: string | null, file: string, text: string, onDefinition: (target?: Target) => void) {
  const session = useRef<Session | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Availability>();
  const [tip, setTip] = useState<{ file: string; text: string; value: string }>();
  const [reports, setReports] = useState(new Map<string, { text: string; items: Diagnostic[] }>());
  const [colors, setColors] = useState(new Map<string, { text: string; tokens: SemanticTokens }>());
  const nextId = useRef(0);
  const receive = useEffectEvent((s: Session, msg: Reply) => {
    if (msg.type === "ready") {
      s.ready = true;
      setState({ label: "HLS 已连接", ready: true });
      sync(s, file, text);
    } else if (msg.type === "unavailable") {
      s.ready = false;
      setState({ label: msg.reason === "missing" ? "服务端未安装 HLS" : "HLS 不可用", error: msg.message });
    } else {
      const buffer = s.buffers.get(msg.file);
      if (!buffer || (msg.version != null && msg.version !== buffer.version)) return;
      if (msg.type === "diagnostics") {
        setReports((all) => new Map(all).set(msg.file, { text: buffer.text, items: msg.items }));
      } else if (msg.type === "tokens") {
        setColors((all) => new Map(all).set(msg.file, { text: buffer.text, tokens: msg }));
      } else if (s.ids[msg.type] === msg.id && msg.file === file && buffer.text === text) {
        if (msg.type === "definition") onDefinition(msg.result);
        else {
          const contents = msg.result?.contents ?? [];
          const value = [contents].flat().map((c) => typeof c === "string" ? c : c.value).join("\n");
          setTip(value ? { file, text, value } : undefined);
        }
      }
    }
  });

  useEffect(() => {
    if (!url) return;
    const address = new URL(url, location.href);
    address.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(address);
    const s: Session = { ws, ready: false, buffers: new Map(), ids: { hover: 0, definition: 0 } };
    session.current = s;
    ws.onmessage = (event) => receive(s, JSON.parse(event.data));
    ws.onclose = () => {
      s.ready = false;
      setState((previous) => previous?.error ? previous : { label: "HLS 已断开", error: "请检查后端连接后重试。" });
    };
    return () => {
      session.current = null;
      ws.onclose = ws.onmessage = null;
      ws.close();
    };
  }, [url, attempt]);

  useEffect(() => {
    if (!url || !file) return;
    const timer = setTimeout(() => sync(session.current, file, text), 250);
    return () => clearTimeout(timer);
  }, [url, file, text]);

  function query(type: "hover" | "definition", offset: number) {
    const s = session.current;
    const buffer = sync(s, file, text);
    if (!s || !buffer) return;
    const lines = text.slice(0, offset).split("\n");
    const position = { line: lines.length - 1, character: lines.at(-1)!.length };
    const id = ++nextId.current;
    s.ids[type] = id;
    s.ws.send(JSON.stringify({ type, id, file, version: buffer.version, position }));
  }
  const report = reports.get(file);
  const coloring = colors.get(file);
  return {
    status: state ?? { label: "HLS 连接中…" }, query,
    semantic: state?.ready && coloring?.text === text ? coloring.tokens : undefined,
    diagnostics: state?.ready && report?.text === text ? report.items : [],
    hover: state?.ready && tip?.file === file && tip.text === text ? tip.value : "",
    clearHover() {
      if (session.current) session.current.ids.hover = 0;
      setTip(undefined);
    },
    retry() { setState(undefined); setReports(new Map()); setColors(new Map()); setTip(undefined); setAttempt((n) => n + 1); },
    sync: () => sync(session.current, file, text),
    saved() {
      const s = session.current;
      const buffer = sync(s, file, text);
      if (s && buffer) s.ws.send(JSON.stringify({ type: "saved", file, version: buffer.version }));
    },
  };
}
