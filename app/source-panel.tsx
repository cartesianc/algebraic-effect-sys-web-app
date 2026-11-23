import { useEffect, useRef, useState } from "react";
import { Alert, Button } from "@mui/material";
import { request, useNamespaceBase, useWorkspace } from "./workspace-api";
import { type SourceLocation } from "./console-model";
import { HandlerCode } from "./handler-code";
import { useEditorHls, type HlsRange, type Position } from "./use-editor-hls";

type Definition = {
  name: string;
  kind: string;
  line: number;
  endLine: number;
  references: string[];
};
type Module = {
  files: string[];
  file: string | null;
  source?: string;
  revision?: string;
  module?: string;
  definitions?: Definition[];
  diagnostics?: { line: number; column: number; message: string }[];
};
export type Draft = { text: string; revision: string };
export type Drafts = Map<string, Draft>;

function textOffset(lines: string[], pos: Position) {
  return lines.slice(0, pos.line).reduce((offset, value) => offset + value.length + 1, 0) + pos.character;
}

function offsetAtPointer(box: HTMLTextAreaElement, pre: HTMLPreElement, x: number, y: number) {
  box.style.pointerEvents = "none";
  pre.style.pointerEvents = "auto";
  try {
    const point = document.caretPositionFromPoint?.(x, y);
    const fallback = !point && document.caretRangeFromPoint?.(x, y);
    const node = point?.offsetNode ?? (fallback && fallback.startContainer);
    if (!node || !pre.contains(node)) return;
    const prefix = document.createRange();
    prefix.selectNodeContents(pre);
    prefix.setEnd(node, point?.offset ?? (fallback ? fallback.startOffset : 0));
    return prefix.toString().length;
  } finally {
    box.style.pointerEvents = "";
    pre.style.pointerEvents = "";
  }
}

export function SourcePanel({
  namespace,
  generated,
  refresh,
  symbol,
  target,
  drafts,
  onDraft,
  onSaved,
}: {
  namespace: string;
  generated: boolean;
  refresh: number;
  symbol: string;
  target?: SourceLocation;
  drafts: Drafts;
  onDraft: (key: string, draft?: Draft) => void;
  onSaved: () => void;
}) {
  const [file, setFile] = useState(target?.file ?? "");
  const [line, setLine] = useState<number>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("");
  const code = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLPreElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [selection, setSelection] = useState<{ file: string; range: HlsRange }>();
  const base = useNamespaceBase();
  const route =
    "/" +
    encodeURIComponent(namespace) +
    (generated ? "/gened" : "/facade/source");
  const result = useWorkspace<Module>(
    route + (file ? "?file=" + encodeURIComponent(file) : ""),
    refresh,
  );
  const doc = result.value;
  const key = JSON.stringify([namespace, doc?.file]);
  const draft = generated ? undefined : drafts.get(key);
  const source = draft?.text ?? doc?.source?.replace(/\r\n?/g, "\n") ?? "";
  const socketPath = generated ? null : base + "/" + encodeURIComponent(namespace) + "/hls";
  const hls = useEditorHls(socketPath, doc?.file ?? "", source, (dest) => {
    if (dest && "file" in dest) {
      setLine(undefined);
      setSelection(dest);
      setFile(dest.file);
      setMessage("");
    } else {
      setMessage(dest ? dest.path + " · L" + dest.line + "\n" + dest.preview : "当前符号没有可定位的项目内定义。");
    }
  });
  useEffect(() => () => clearTimeout(hoverTimer.current), [doc?.file, source]);
  const defs = doc?.definitions ?? [];
  const picked =
    defs.find((d) => d.line === line) ?? defs.find((d) => d.name === symbol);
  const requested =
    !draft &&
    line === undefined &&
    target?.file === doc?.file &&
    target?.revision === doc?.revision
      ? target
      : undefined;
  const start = picked?.line ?? requested?.line,
    end = picked?.endLine ?? requested?.endLine;
  useEffect(() => {
    const box = code.current;
    if (!box || !start || !end || !doc) return;
    const lines = box.value.split("\n");
    const offset = lines
      .slice(0, start - 1)
      .reduce((n, s) => n + s.length + 1, 0);
    box.setSelectionRange(
      offset,
      offset + lines.slice(start - 1, end).join("\n").length,
    );
    box.scrollTop = (start - 1) * 21;
    box.focus({ preventScroll: true });
  }, [doc, start, end]);
  useEffect(() => {
    const box = code.current;
    if (!box || !selection || selection.file !== doc?.file) return;
    const lines = box.value.split("\n");
    box.setSelectionRange(textOffset(lines, selection.range.start), textOffset(lines, selection.range.end));
    box.scrollTop = Math.max(0, (selection.range.start.line - 2) * 21);
    box.focus({ preventScroll: true });
  }, [doc, selection]);

  async function save() {
    if (!draft || !doc?.file || pending) return;
    setPending(true);
    setMessage("");
    try {
      await request(base + route + "?file=" + encodeURIComponent(doc.file), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "If-Match": '"' + draft.revision + '"',
        },
        body: JSON.stringify(draft.text),
      });
      hls.saved();
      onDraft(key);
      onSaved();
      setMessage("业务源码已保存");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  if (result.error) return <Alert severity="error">{result.error}</Alert>;
  if (!doc) return <div className="loading">正在读取模块…</div>;
  if (!doc.file)
    return (
      <Alert severity="info">
        {generated
          ? "磁盘上没有 Generated Haskell 模块。编译后可在此审阅。"
          : "没有手写 Haskell 模块。"}
      </Alert>
    );
  return (
    <div className="source-panel">
      <aside className="file-list">
        <h3>{generated ? "Generated 模块" : "业务源码模块"}</h3>
        {doc.files.map((f) => (
          <button
            key={f}
            className={doc.file === f ? "picked" : ""}
            disabled={pending}
            onClick={() => {
              hls.sync();
              hls.clearHover();
              setSelection(undefined);
              setFile(f);
              setLine(undefined);
              setFilter("");
              setMessage("");
            }}
          >
            {f}
            {!generated && drafts.has(JSON.stringify([namespace, f]))
              ? " •"
              : ""}
          </button>
        ))}
        {!!defs.length && (
          <>
            <h3>定义 · {defs.length}</h3>
            <input
              aria-label="筛选定义"
              placeholder="筛选定义"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            {defs
              .filter((d) =>
                d.name.toLowerCase().includes(filter.toLowerCase()),
              )
              .map((d) => (
                <button
                  key={d.line + ":" + d.name}
                  onClick={() => { setSelection(undefined); setLine(d.line); }}
                  className={picked === d ? "picked" : ""}
                >
                  {d.name} <small>L{d.line}</small>
                </button>
              ))}
          </>
        )}
      </aside>
      <div className="source-body">
        <div className="source-head">
          <b>{doc.module ?? doc.file}</b>
          <span>
            {generated ? "磁盘产物 · 只读" : draft ? "未保存" : "手写源码"}
          </span>
          {!generated && <span role="status">{hls.status.label}</span>}
          {!generated && hls.status.ready && (
            <Button size="small" onClick={() => hls.query("definition", code.current?.selectionStart ?? 0)}>
              转到定义 (F12)
            </Button>
          )}
          {!generated && (
            <Button size="small" disabled={!draft || pending} onClick={save}>
              {pending ? "保存中…" : "保存"}
            </Button>
          )}
          {draft && (
            <Button
              size="small"
              disabled={pending}
              onClick={() => {
                onDraft(key);
                setMessage("");
              }}
            >
              撤销草稿
            </Button>
          )}
        </div>
        {!generated && hls.status.error && (
          <div className="source-message hls-status">
            <details><summary>配置 HLS</summary>
              <p>{hls.status.error}</p>
              <p>在 FastAPI 所在机器运行 <code>ghcup install hls</code>，确认 HLS 支持项目的 GHC 版本。
                {" "}<a href="https://haskell-language-server.readthedocs.io/en/stable/installation.html" target="_blank" rel="noreferrer">安装指南</a>
              </p>
            </details>
            <Button size="small" onClick={hls.retry}>重新连接</Button>
          </div>
        )}
        {message && (
          <div role="status" className="source-message">
            {message}
          </div>
        )}
        {draft && draft.revision !== doc.revision && (
          <Alert severity="warning">
            磁盘版本已变化。草稿仍保留，可复制后重新编辑。
          </Alert>
        )}
        {target?.file === doc.file && target.revision !== doc.revision && (
          <Alert severity="info">
            源码已有更新。请从当前定义列表重新定位。
          </Alert>
        )}
        {doc.diagnostics?.map((d, i) => (
          <Alert key={i} severity="warning">
            L{d.line} · {d.message}
          </Alert>
        ))}
        {generated &&
          symbol &&
          !defs.some((d) => d.name === symbol) &&
          !file && (
            <Alert severity="info">当前磁盘模块没有 {symbol} 的定义。</Alert>
          )}
        {picked && (
          <div className="definition-line">
            <b>{picked.name}</b> · L{picked.line}–{picked.endLine}
            {picked.references.length > 0 && (
              <>
                　模块内同名引用{" "}
                {picked.references.map((name) => (
                  <button
                    key={name}
                    onClick={() => {
                      const targets = defs.filter((d) => d.name === name);
                      if (targets.length === 1) setLine(targets[0].line);
                      else setFilter(name);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        <div className="source-editor">
          <pre aria-hidden="true" ref={mirror}>
            <HandlerCode source={source} semantic={hls.semantic} />
          </pre>
          <textarea
            ref={code}
            aria-label={generated ? "生成源码" : "编辑业务源码"}
            spellCheck={false}
            readOnly={generated || pending}
            wrap="off"
            value={source}
            onKeyDown={(event) => {
              if (event.key === "F12" && hls.status.ready) {
                event.preventDefault();
                hls.query("definition", event.currentTarget.selectionStart);
              }
            }}
            onPointerMove={(event) => {
              if (!hls.status.ready || event.buttons || event.pointerType === "touch") return;
              clearTimeout(hoverTimer.current);
              const { clientX, clientY, currentTarget } = event;
              hoverTimer.current = setTimeout(() => {
                const offset = mirror.current && offsetAtPointer(currentTarget, mirror.current, clientX, clientY);
                if (offset != null) hls.query("hover", offset);
                else hls.clearHover();
              }, 350);
            }}
            onPointerLeave={() => { clearTimeout(hoverTimer.current); hls.clearHover(); }}
            onScroll={(e) => {
              const { scrollLeft, scrollTop } = e.currentTarget;
              if (mirror.current)
                mirror.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
            }}
            onChange={(e) =>
              onDraft(key, {
                text: e.target.value,
                revision: draft?.revision ?? doc.revision!,
              })
            }
          />
          {hls.hover && <output className="source-hover">{hls.hover}</output>}
        </div>
        {!!hls.diagnostics.length && (
          <div className="source-diagnostics" aria-label="HLS 诊断">
            {hls.diagnostics.map((d, i) => (
              <button key={i} onClick={() => setSelection({ file: doc.file!, range: d.range })}>
                <strong>{d.severity === 1 ? "错误" : d.severity === 2 ? "警告" : "提示"} · L{d.range.start.line + 1}</strong>
                {" "}{d.message}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
