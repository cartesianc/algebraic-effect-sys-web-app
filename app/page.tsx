"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  CircularProgress,
  IconButton,
  ThemeProvider,
  createTheme,
} from "@mui/material";
import {
  Braces,
  ChevronRight,
  Code2,
  FileCode2,
  FolderCode,
  Hammer,
  Play,
  Plus,
  RefreshCw,
  Terminal,
  X,
} from "lucide-react";
import { Graph } from "./graph";
import { AssetPanel, declaredProducer } from "./asset-panel";
import { workflowView } from "./chain-view";
import { facadeGraph, planGraph, scriptSteps } from "./workbench-graph";
import { CommandOutput, useCommand } from "./command-panel";
import { RegistrationDialog } from "./registration-dialog";
import {
  declaredHandlers,
  flatten,
  type Effect,
  type Facade,
  type Snapshot,
} from "./console-model";
import { fromReport, useWorkflowReport } from "./workflow-report";
import { SourcePanel, type Draft, type Drafts } from "./source-panel";
import { useWorkspace } from "./workspace-api";

const theme = createTheme({
  palette: { primary: { main: "#117a66" } },
  typography: {
    fontFamily: "Inter, 'Segoe UI', 'Microsoft YaHei', sans-serif",
  },
});
const empty: Effect[] = [];
const tabs = {
  facade: "声明图",
  source: "手写源码",
  gened: "生成源码",
  plan: "gen 剧本",
  workflow: "Workflow",
};
type Tab = keyof typeof tabs;

export default function Home() {
  const [tab, setTab] = useState<Tab>("facade");
  const [chosen, setChosen] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [symbol, setSymbol] = useState("");
  const [method, setMethod] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Drafts>(new Map());
  const names = useWorkspace<string[]>("?workflow=true", revision);
  const list = names.value;
  const ns = list?.includes(chosen)
    ? chosen
    : list?.includes("LinesDemo")
      ? "LinesDemo"
      : (list?.[0] ?? "");
  const route = "/" + encodeURIComponent(ns);
  const editing = tab === "facade" || tab === "source";
  const facade = useWorkspace<Facade>(
    ns && tab === "facade" ? route + "/facade" : null,
    revision,
  );
  const plan = useWorkspace<Snapshot>(
    ns && tab === "plan" ? route + "/plan" : null,
    revision,
  );
  const ast = useWorkflowReport(tab === "workflow" ? ns : "", String(revision));
  const tree = useMemo(
    () => ast.report && fromReport(ast.report.workflow),
    [ast.report],
  );
  const effects = useMemo(
    () => facade.value?.registrations.map((r) => r.effect) ?? empty,
    [facade.value],
  );
  const producer = useMemo(
    () => declaredProducer(effects, selected),
    [effects, selected],
  );
  const view = useMemo(() => {
    if (tab === "facade" && facade.value && !facade.value.error)
      return facadeGraph(effects, producer);
    if (tab === "plan" && plan.value?.chains)
      return planGraph(plan.value, selected);
    if (tab === "workflow" && tree) return workflowView(tree, selected);
    return null;
  }, [tab, facade.value, effects, producer, plan.value, selected, tree]);
  const command = useCommand(() => setRevision((r) => r + 1));
  const current = view?.items.find((n) => n.id === selected);
  const reg = (facade.value ?? plan.value)?.registrations.find(
    (r) => r.effect.name === selected,
  )?.effect;
  const bindings =
    plan.value?.bindings.filter((b) => b.effect === selected) ?? [];
  const entry = bindings.find((b) => b.method === method) ?? bindings[0];
  const steps =
    entry && plan.value ? scriptSteps(plan.value, entry.method) : [];
  const node =
    tree && flatten(tree).find((n) => JSON.stringify(n.path) === selected);
  const problem =
    names.error ||
    facade.error ||
    facade.value?.error ||
    plan.error ||
    (tab === "workflow" && ast.error);
  useEffect(() => {
    const read = () => {
      const id = location.hash.slice(1);
      setTab(Object.hasOwn(tabs, id) ? (id as Tab) : "facade");
      if (!id || id === "console")
        history.replaceState(history.state, "", "#facade");
      setAdding(false);
      setSearch("");
      setNotice("");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    if (!drafts.size) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts]);
  function updateDraft(key: string, draft?: Draft) {
    setDrafts((old) => {
      const next = new Map(old);
      if (draft) next.set(key, draft);
      else next.delete(key);
      return next;
    });
  }
  function openSource(name: string) {
    setSymbol(name);
  }
  function select(id: string) {
    setSelected(id === selected ? "" : id);
    setMethod("");
  }
  return (
    <ThemeProvider theme={theme}>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="logo" aria-hidden="true" />
            aged donkey
          </div>
          <div className="side-label">工作台</div>
          <nav>
            {[
              {
                id: "facade",
                title: "代码编辑端",
                Icon: Code2,
                active: editing,
              },
              {
                id: "gened",
                title: "代码分析端",
                Icon: FileCode2,
                active: !editing,
              },
            ].map(({ id, title, Icon, active }) => (
              <a
                key={id}
                href={"#" + id}
                className={active ? "chosen" : ""}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={17} />
                {title}
              </a>
            ))}
          </nav>
          <div className="side-label projects">
            命名空间 <em>{list?.length ?? "…"}</em>
          </div>
          <div className="names">
            {list?.map((n) => (
              <button
                key={n}
                className={n === ns ? "current" : ""}
                onClick={() => {
                  setChosen(n);
                  setSelected("");
                  setSymbol("");
                  setAdding(false);
                  setNotice("");
                  setSearch("");
                }}
              >
                <FolderCode size={15} />
                {n}
                {n === ns && <i />}
              </button>
            ))}
          </div>
          <div className="side-foot">
            <Braces size={17} /> Haskell EDSL
          </div>
        </aside>
        <main>
          <header className="topbar">
            <div className="breadcrumb">
              <FolderCode size={16} />
              工作区
              <ChevronRight size={14} />
              <b>{ns || "选择命名空间"}</b>
              <ChevronRight size={14} />
              {editing ? "Facade" : "Gened"}
            </div>
            <nav className="view-tabs" aria-label="视图">
              {(Object.keys(tabs) as Tab[])
                .filter((k) => editing === (k === "facade" || k === "source"))
                .map((k) => (
                  <a
                    href={"#" + k}
                    key={k}
                    aria-current={k === tab ? "page" : undefined}
                  >
                    {tabs[k]}
                  </a>
                ))}
            </nav>
            {facade.value && (
              <div className="bar-stats">
                <span>
                  注册 <b>{facade.value.registrations.length}</b>
                </span>
                <span>
                  Handler{" "}
                  <b>
                    {
                      new Set(
                        facade.value.registrations.flatMap(({ effect }) =>
                          declaredHandlers(effect),
                        ),
                      ).size
                    }
                  </b>
                </span>
              </div>
            )}
            {plan.value?.chains && (
              <div className="bar-stats">
                <span>
                  消费节点 <b>{plan.value.chains.length}</b>
                </span>
              </div>
            )}
            <div className="bar-tools">
              {view && (
                <input
                  className="work-search"
                  aria-label="查找节点"
                  placeholder="查找节点"
                  list="node-names"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    const n = view.items.find(
                      (n) => n.label === e.target.value,
                    );
                    if (n) setSelected(n.id);
                  }}
                />
              )}
              <datalist id="node-names">
                {view?.items.map((n) => (
                  <option key={n.id} value={n.label} />
                ))}
              </datalist>
              {tab === "facade" && (
                <Button
                  size="small"
                  variant="contained"
                  disabled={!facade.value?.editable}
                  startIcon={<Plus size={15} />}
                  onClick={() => setAdding(true)}
                >
                  添加注册
                </Button>
              )}
              {tab === "workflow" &&
                (ast.state === "stale" || ast.state === "missing") && (
                  <>
                    <span className="ast-state">
                      {ast.source === "optimized"
                        ? "当前 AST 预览"
                        : ast.state === "stale"
                          ? "工作流报告已过期"
                          : "尚无工作流报告"}
                    </span>
                    <Button
                      disabled={ast.busy || command.result?.running}
                      onClick={ast.optimize}
                    >
                      AST 优化
                    </Button>
                  </>
                )}
              <Button
                size="small"
                disabled={!ns || command.result?.running}
                startIcon={<Hammer size={15} />}
                onClick={() => command.start(ns, "compile")}
              >
                编译
              </Button>
              <Button
                size="small"
                disabled={!ns || command.result?.running}
                startIcon={<Play size={15} />}
                onClick={() => command.start(ns, "run")}
              >
                执行
              </Button>
              {command.result && !command.open && (
                <IconButton
                  aria-label="打开输出"
                  onClick={() => command.setOpen(true)}
                >
                  <Terminal size={16} />
                </IconButton>
              )}
              <IconButton
                aria-label="刷新工作区"
                onClick={() => setRevision((r) => r + 1)}
              >
                <RefreshCw size={16} />
              </IconButton>
            </div>
          </header>
          <section className="canvas" aria-label={tabs[tab]}>
            {notice && (
              <Alert severity="success" onClose={() => setNotice("")}>
                {notice}
              </Alert>
            )}
            {problem && (
              <Alert severity="error" className="ast-diagnostics">
                {problem}
              </Alert>
            )}
            {tab === "workflow" &&
              ast.report?.diagnostics.map((d, i) => (
                <Alert severity="warning" key={i}>
                  {d}
                </Alert>
              ))}
            {ns && (tab === "source" || tab === "gened") ? (
              <SourcePanel
                key={ns + tab}
                namespace={ns}
                generated={tab === "gened"}
                refresh={revision}
                symbol={symbol}
                drafts={drafts}
                onDraft={updateDraft}
                onSaved={() => setRevision((r) => r + 1)}
              />
            ) : view ? (
              <div
                className={
                  tab === "facade" ? "console-workspace" : "workflow-workspace"
                }
              >
                <div className="chain-canvas">
                  <Graph
                    key={
                      ns +
                      tab +
                      revision +
                      (tab === "workflow" ? ast.version : "")
                    }
                    view={view}
                    producer={producer}
                    selected={selected}
                    selectLinks={tab !== "workflow"}
                    onSelect={select}
                    search={search}
                  />
                  {current &&
                    !(tab === "facade" && current.kind === "Asset") && (
                      <aside className="inspector">
                        <div className="panel-bar">
                          <strong>{tabs[tab]}</strong>
                          <IconButton
                            aria-label="关闭详情"
                            onClick={() => setSelected("")}
                          >
                            <X size={16} />
                          </IconButton>
                        </div>
                        <div className="inspect-head">
                          <small>{current.kind}</small>
                          <h2>{current.label}</h2>
                          {tab === "workflow" && node && (
                            <>
                              <code>AST [{node.path.join(", ")}]</code>
                              {node.effect && (
                                <Button
                                  href="#facade"
                                  onClick={() => setSelected(node.effect!)}
                                >
                                  查看声明
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                        {reg && tab === "facade" && (
                          <div className="inspect-group">
                            <h3>注册声明</h3>
                            <dl>
                              <dt>Input</dt>
                              <dd>{reg.input}</dd>
                              {reg.typing.asset && (
                                <>
                                  <dt>产出</dt>
                                  <dd>
                                    {reg.typing.asset.contract} ·{" "}
                                    {reg.typing.asset.type}
                                  </dd>
                                </>
                              )}
                              <dt>Handler</dt>
                              <dd>
                                {declaredHandlers(reg).join(" · ") || "—"}
                              </dd>
                              <dt>Demands</dt>
                              <dd>
                                {reg.demands.map((d) => (
                                  <div key={d.access + d.contract}>
                                    {d.access} {d.contract}
                                  </div>
                                ))}
                              </dd>
                            </dl>
                            <Button href="#source">编辑声明源码</Button>
                            {(reg.typing.kind === "Excu" ||
                              reg.typing.kind === "Scoped") && (
                              <Button href="#plan">查看 gen 剧本</Button>
                            )}
                          </div>
                        )}
                        {tab === "plan" && plan.value && (
                          <div className="inspect-group">
                            <h3>gen 剧本</h3>
                            <small>
                              {new Date(plan.value.analyzedAt).toLocaleString()}{" "}
                              · 当前声明
                            </small>
                            {bindings.length > 1 && (
                              <select
                                aria-label="选择入口方法"
                                value={entry.method}
                                onChange={(e) => setMethod(e.target.value)}
                              >
                                {bindings.map((b) => (
                                  <option key={b.method}>{b.method}</option>
                                ))}
                              </select>
                            )}
                            <ol className="script-steps">
                              {steps.map((s, i) => (
                                <li key={i}>
                                  <small>
                                    {s.via} · {s.effect}
                                  </small>
                                  {s.method ? (
                                    <a
                                      href="#gened"
                                      onClick={() => openSource(s.method)}
                                    >
                                      {s.method}
                                    </a>
                                  ) : (
                                    <span>会话交付</span>
                                  )}
                                  {s.handler && <code>{s.handler}</code>}
                                </li>
                              ))}
                            </ol>
                            {!!entry?.source && (
                              <details>
                                <summary>Handler 实现</summary>
                                <pre>{entry.source}</pre>
                              </details>
                            )}
                          </div>
                        )}
                      </aside>
                    )}
                </div>
                {tab === "facade" && (
                  <AssetPanel
                    effects={effects}
                    selected={selected}
                    select={select}
                    producer={producer}
                  />
                )}
              </div>
            ) : (
              !problem && (
                <div className="loading">
                  {!ns && list?.length === 0 ? (
                    "工作树中没有命名空间。"
                  ) : tab === "plan" && plan.value ? (
                    "这份快照没有 gen 剧本。"
                  ) : tab === "workflow" && ast.state ? (
                    "点击 AST 优化预览当前工作流。"
                  ) : (
                    <>
                      <CircularProgress size={20} />
                      正在读取…
                    </>
                  )}
                </div>
              )
            )}
          </section>
          {adding && facade.value && (
            <RegistrationDialog
              data={facade.value}
              onClose={() => setAdding(false)}
              onCreated={(_, name) => {
                setAdding(false);
                setSelected(name);
                setNotice("注册已保存，剧本已按新声明重新生成。");
                setRevision((r) => r + 1);
              }}
            />
          )}
          {command.open && command.result && (
            <CommandOutput
              result={command.result}
              hide={() => command.setOpen(false)}
              stop={command.stop}
            />
          )}
        </main>
      </div>
    </ThemeProvider>
  );
}
