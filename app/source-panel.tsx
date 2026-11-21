import { useEffect, useRef, useState } from "react";
import { Alert, Button } from "@mui/material";
import { request, useNamespaceBase, useWorkspace } from "./workspace-api";
import { type SourceLocation } from "./console-model";
import { HandlerCode } from "./handler-code";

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
      onDraft(key);
      onSaved();
      setMessage("已保存到 Facade");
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
  const source = draft?.text ?? doc.source ?? "";
  return (
    <div className="source-panel">
      <aside className="file-list">
        <h3>{generated ? "Generated 模块" : "Facade 模块"}</h3>
        {doc.files.map((f) => (
          <button
            key={f}
            className={doc.file === f ? "picked" : ""}
            disabled={pending}
            onClick={() => {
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
                  onClick={() => setLine(d.line)}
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
            <HandlerCode source={source} />
          </pre>
          <textarea
            ref={code}
            aria-label={generated ? "生成源码" : "编辑 Facade 源码"}
            spellCheck={false}
            readOnly={generated || pending}
            wrap="off"
            value={source}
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
        </div>
      </div>
    </div>
  );
}
