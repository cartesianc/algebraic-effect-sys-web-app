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
import { HandlerCode } from "./handler-code";
import { DeclarationDetails, FacadeCards } from "./facade-cards";
import { AssetPanel, PlanAssetPanel } from "./asset-panel";
import { workflowView } from "./chain-view";
import {
  consumerAncestors,
  expandPlanAsset,
  facadeGraph,
  planAssets,
  planGraph,
  scriptSteps,
} from "./workbench-graph";
import { CommandOutput, useCommand } from "./command-panel";
import { RegistrationDialog } from "./registration-dialog";
import {
  flatten,
  type Facade,
  type Snapshot,
  type SourceLocation,
} from "./console-model";
import { fromReport, useWorkflowReport } from "./workflow-report";
import { SourcePanel, type Draft, type Drafts } from "./source-panel";
import {
  NamespaceBase,
  request,
  useNamespaceBase,
  useWorkspace,
} from "./workspace-api";
import { ProjectPanel, projectsUrl, type Project } from "./project-panel";

const theme = createTheme({
  palette: { primary: { main: "#117a66" } },
  typography: {
    fontFamily: "Inter, 'Segoe UI', 'Microsoft YaHei', sans-serif",
  },
});
const empty: string[] = [];
const tabs = {
  facade: "手写声明图",
  cards: "注册卡片",
  source: "手写源码",
  plan: "生成 Effect 图",
  gened: "生成源码",
  workflow: "Workflow",
};
type Tab = keyof typeof tabs;
const facadeTabs = ["facade", "cards", "source"] as const;
const reviewTabs = ["plan", "gened", "workflow"] as const;
const declarationTab = (tab: Tab) => tab === "facade" || tab === "cards";

function MissingPrototype({
  route,
  onGenerated,
  disabled,
}: {
  route: string;
  onGenerated: () => void;
  disabled: boolean;
}) {
  const base = useNamespaceBase();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request(base + route + "/plan", { method: "POST" });
      onGenerated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="loading" role="status">
      {error && <Alert severity="error">{error}</Alert>}
      <span>{busy ? "正在生成图分析…" : "尚无 Generated/Prototype.hs"}</span>
      <Button
        variant="contained"
        title="运行框架的 workflow 命令，生成本命名空间的 Generated 模块"
        disabled={disabled || busy}
        onClick={generate}
      >
        生成图分析
      </Button>
    </div>
  );
}

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [active, setActive] = useState<Project>();
  const [projectError, setProjectError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [catalogRevision, setCatalogRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<Project[]>(projectsUrl, { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted) return;
        const linked = new URLSearchParams(location.search).get("project");
        const wanted = linked ?? localStorage.getItem("agedDonkey.project");
        const selected =
          rows.find((p) => p.id === wanted) ?? (linked ? undefined : rows[0]);
        setProjects(rows);
        setActive(selected);
        setProjectError(
          linked && !selected ? "此链接指向的项目未登记，请选择项目。" : "",
        );
        setLoaded(true);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setProjectError(String(e.message));
          setLoaded(true);
        }
      });
    return () => controller.abort();
  }, [catalogRevision]);
  function chooseProject(project: Project) {
    setProjects((rows) => [
      ...rows.filter((p) => p.id !== project.id),
      project,
    ]);
    setActive(project);
    setLoaded(true);
    setProjectError("");
    localStorage.setItem("agedDonkey.project", project.id);
    const url = new URL(location.href);
    url.searchParams.set("project", project.id);
    history.replaceState(history.state, "", url);
  }
  return (
    <NamespaceBase.Provider
      value={active ? projectsUrl + "/" + active.id + "/namespaces" : ""}
    >
      <Workbench
        key={active ? active.id + active.executable : "no-project"}
        projects={projects}
        activeProject={active}
        chooseProject={chooseProject}
        refreshProjects={() => setCatalogRevision((r) => r + 1)}
        projectError={projectError}
        projectsLoaded={loaded}
      />
    </NamespaceBase.Provider>
  );
}

function Workbench({
  projects,
  activeProject,
  chooseProject,
  refreshProjects,
  projectError,
  projectsLoaded,
}: {
  projects: Project[];
  activeProject?: Project;
  chooseProject: (project: Project) => void;
  refreshProjects: () => void;
  projectError: string;
  projectsLoaded: boolean;
}) {
  const [tab, setTab] = useState<Tab>("plan");
  const [chosen, setChosen] = useState("");
  const [revision, setRevision] = useState(0);
  const [planRevision, setPlanRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [openAsset, setOpenAsset] = useState<string | null>(null);
  const [symbol, setSymbol] = useState("");
  const [sourceTarget, setSourceTarget] = useState<SourceLocation>();
  const [method, setMethod] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Drafts>(new Map());
  const names = useWorkspace<string[]>(
    activeProject ? "?workflow=true" : null,
    revision,
  );
  const list = names.value;
  const ns = list?.includes(chosen)
    ? chosen
    : list?.includes("LinesDemo")
      ? "LinesDemo"
      : (list?.[0] ?? "");
  const route = "/" + encodeURIComponent(ns);
  const editing = declarationTab(tab) || tab === "source";
  const facade = useWorkspace<Facade>(
    ns && declarationTab(tab) ? route + "/facade" : null,
    revision,
  );
  const plan = useWorkspace<Snapshot | null>(
    ns && tab === "plan" ? route + "/plan" : null,
    revision + planRevision,
  );
  const ast = useWorkflowReport(tab === "workflow" ? ns : "", String(revision));
  const tree = useMemo(
    () => ast.report && fromReport(ast.report.workflow),
    [ast.report],
  );
  const selectedCard = facade.value?.graph?.cards.find(
    (c) => c.id === selected,
  );
  const assets = useMemo(
    () => (plan.value ? planAssets(plan.value) : []),
    [plan.value],
  );
  const ancestors = useMemo(
    () => consumerAncestors(plan.value?.chains ?? [], selected),
    [plan.value, selected],
  );
  const expanded = useMemo(() => {
    const asset = assets.find((a) => a.name === openAsset);
    return asset && plan.value?.chains
      ? expandPlanAsset(plan.value.chains, asset)
      : null;
  }, [plan.value, assets, openAsset]);
  const producer =
    tab === "plan"
      ? (expanded?.focus ?? empty)
      : selectedCard?.category === "asset"
        ? selectedCard.producerChain
        : empty;
  const view = useMemo(() => {
    if (tab === "facade" && facade.value?.graph)
      return facadeGraph(facade.value.graph, producer);
    if (tab === "plan" && plan.value?.chains)
      return planGraph(plan.value, ancestors, expanded);
    if (tab === "workflow" && tree) return workflowView(tree, selected);
    return null;
  }, [
    tab,
    facade.value,
    producer,
    plan.value,
    selected,
    ancestors,
    expanded,
    tree,
  ]);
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
    projectError ||
    names.error ||
    facade.error ||
    facade.value?.error ||
    plan.error ||
    (tab === "workflow" && ast.error);
  useEffect(() => {
    const read = () => {
      const id = location.hash.slice(1);
      setTab(Object.hasOwn(tabs, id) ? (id as Tab) : "plan");
      if (!id || id === "console")
        history.replaceState(history.state, "", "#plan");
      setOpenAsset(null);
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
    if (tab === "plan" && id.startsWith("asset:")) {
      toggleAsset(id.slice(6));
      return;
    }
    if (!id) setOpenAsset(null);
    setSelected(id === selected ? "" : id);
    setMethod("");
  }
  function toggleAsset(name: string) {
    setOpenAsset((open) => (open === name ? null : name));
    if (!plan.value?.chains?.some((c) => c.effect === selected))
      setSelected("");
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
                id: facadeTabs[0],
                title: "Facade 编译端",
                Icon: Code2,
                active: editing,
              },
              {
                id: reviewTabs[0],
                title: "Gen 审阅端",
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
          <ProjectPanel
            count={list?.length}
            projects={projects}
            active={activeProject}
            onProject={chooseProject}
            blocked={drafts.size > 0 || !!command.result?.running}
            onNamespace={(name) => {
              setChosen(name);
              setSelected("");
              setOpenAsset(null);
              setSourceTarget(undefined);
              setNotice("已创建命名空间 " + name);
              location.hash = "facade";
              setRevision((r) => r + 1);
            }}
          />
          <div className="names">
            {list?.map((n) => (
              <button
                key={n}
                className={n === ns ? "current" : ""}
                onClick={() => {
                  setChosen(n);
                  setSelected("");
                  setOpenAsset(null);
                  setSymbol("");
                  setSourceTarget(undefined);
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
              {activeProject?.name ?? "工作区"}
              <ChevronRight size={14} />
              <b>{ns || "选择命名空间"}</b>
              <ChevronRight size={14} />
              {editing ? "Facade" : "Gened"}
            </div>
            <nav className="view-tabs" aria-label="视图">
              {(editing ? facadeTabs : reviewTabs).map((k) => (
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
                    {Object.keys(facade.value.graph?.handlers ?? {}).length}
                  </b>
                </span>
              </div>
            )}
            {plan.value?.chains && (
              <div className="bar-stats">
                <span title="读取生成模块中的 Effect 图">Prototype.hs</span>
                <span>
                  消费节点 <b>{plan.value.chains.length}</b>
                </span>
              </div>
            )}
            <div className="bar-tools">
              {(view || tab === "cards") && (
                <input
                  className="work-search"
                  aria-label="查找节点"
                  placeholder={
                    tab === "cards" ? "搜索注册或 Handler" : "查找节点"
                  }
                  list="node-names"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    const n = view?.items.find(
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
              {declarationTab(tab) && (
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
                onClick={() => {
                  setRevision((r) => r + 1);
                  if (!drafts.size && !command.result?.running)
                    refreshProjects();
                }}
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
                symbol={tab === "gened" ? symbol : ""}
                target={tab === "source" ? sourceTarget : undefined}
                drafts={drafts}
                onDraft={updateDraft}
                onSaved={() => setRevision((r) => r + 1)}
              />
            ) : tab === "cards" && facade.value?.graph ? (
              <FacadeCards
                registrations={facade.value.registrations}
                graph={facade.value.graph}
                selected={selected}
                select={select}
                search={search}
                openFile={setSourceTarget}
              />
            ) : view ? (
              <div
                className={
                  tab === "workflow"
                    ? "workflow-workspace"
                    : "console-workspace"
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
                  {current && current.kind !== "Asset" && (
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
                      {reg &&
                        selectedCard?.category === "effect" &&
                        facade.value?.graph && (
                          <DeclarationDetails
                            card={selectedCard}
                            effect={reg}
                            graph={facade.value.graph}
                            openFile={setSourceTarget}
                          />
                        )}
                      {tab === "plan" && plan.value && (
                        <div className="inspect-group">
                          <h3>gen 剧本</h3>
                          <small>
                            {new Date(plan.value.analyzedAt).toLocaleString()} ·
                            Generated/Prototype.hs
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
                          {entry?.shape && (
                            <details>
                              <summary>生成的方法结构</summary>
                              <pre>{entry.shape}</pre>
                            </details>
                          )}
                          {!!entry?.source && (
                            <details>
                              <summary>Handler 实现</summary>
                              <pre>
                                <HandlerCode source={entry.source} />
                              </pre>
                            </details>
                          )}
                        </div>
                      )}
                    </aside>
                  )}
                </div>
                {tab === "facade" && facade.value?.graph && (
                  <AssetPanel
                    graph={facade.value.graph}
                    selected={selected}
                    select={select}
                  />
                )}
                {tab === "plan" && (
                  <PlanAssetPanel
                    assets={assets}
                    ancestors={ancestors}
                    expanded={openAsset}
                    toggle={toggleAsset}
                  />
                )}
              </div>
            ) : tab === "plan" && plan.value === null && ns && !problem ? (
              <MissingPrototype
                key={ns}
                route={route}
                disabled={!!command.result?.running}
                onGenerated={() => setPlanRevision((r) => r + 1)}
              />
            ) : (
              !problem && (
                <div className="loading">
                  {!activeProject && projectsLoaded ? (
                    "导入已有项目，或新建项目开始工作。"
                  ) : !ns && list?.length === 0 ? (
                    "工作树中没有命名空间。"
                  ) : tab === "plan" && plan.value ? (
                    "这份快照没有 gen 剧本。"
                  ) : tab === "workflow" && ast.state ? (
                    "点击 AST 优化预览当前工作流。"
                  ) : (
                    <>
                      <CircularProgress size={20} />
                      {tab === "plan"
                        ? "正在读取 Generated/Prototype.hs…"
                        : "正在读取…"}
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
                setNotice("注册已保存。");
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
