"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  CircularProgress,
  IconButton,
  Menu,
  MenuItem,
  ThemeProvider,
  Tooltip,
  createTheme,
} from "@mui/material";
import {
  ChevronRight,
  CircleQuestionMark,
  Code2,
  FileCode2,
  FolderCode,
  Hammer,
  Languages,
  Play,
  Plus,
  RefreshCw,
  Terminal,
} from "lucide-react";
import { Graph } from "./graph";
import { GraphInspector } from "./graph-inspector";
import { NodeMetadata } from "./node-metadata";
import { TranslationButton } from "./translation-button";
import { AliasContext, nodeLabel, useNodeAliases } from "./node-aliases";
import { MethodCards } from "./effect-detail-card";
import { HandlerCode } from "./handler-code";
import { DeclarationDetails, FacadeCards } from "./facade-cards";
import { DeclarationAssetDetails, PlanAssetDetails } from "./asset-detail";
import { AssetEditDialog } from "./asset-edit-dialog";
import { PlanAssetPanel } from "./asset-panel";
import { workflowView } from "./chain-view";
import {
  consumerAncestors,
  facadeGraph,
  planAssets,
  planGraph,
} from "./workbench-graph";
import { CommandOutput, useCommand } from "./command-panel";
import { RegistrationDialog } from "./registration-dialog";
import {
  AuthoringDialog,
  creationLabels,
  type Creation,
} from "./authoring-dialog";
import {
  flatten,
  type Facade,
  type FacadeAsset,
  type Snapshot,
  type SourceLocation,
} from "./console-model";
import { fromReport, useWorkflowReport } from "./workflow-report";
import { WorkflowConsumer } from "./workflow-consumer";
import { WorkflowEditor } from "./workflow-editor";
import { SourcePanel, type Draft, type Drafts } from "./source-panel";
import {
  NamespaceBase,
  request,
  useNamespaceBase,
  useWorkspace,
} from "./workspace-api";
import {
  ProjectDialog,
  ProjectPanel,
  projectsUrl,
  type Project,
  type ProjectMode,
} from "./project-panel";

const theme = createTheme({
  palette: { primary: { main: "#117a66" } },
  typography: {
    fontFamily: "Inter, 'Segoe UI', 'Microsoft YaHei', sans-serif",
  },
});
const tabs = {
  facade: "手写声明图",
  cards: "注册卡片",
  source: "手写源码",
  "workflow-edit": "Workflow",
  plan: "生成 Effect 图",
  gened: "生成源码",
  workflow: "Workflow",
};
type Tab = keyof typeof tabs;
const facadeTabs = ["facade", "workflow-edit", "cards", "source"] as const;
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
  const [chosen, setChosen] = useState("");
  const [projectError, setProjectError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [catalogRevision, setCatalogRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<Project[]>(projectsUrl, { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted) return;
        const params = new URLSearchParams(location.search);
        const linked = params.get("project");
        const wanted = linked ?? localStorage.getItem("agedDonkey.project");
        const selected =
          rows.find((p) => p.id === wanted) ?? (linked ? undefined : rows[0]);
        setProjects(rows);
        setActive(selected);
        setChosen(
          selected && linked === selected.id
            ? (params.get("namespace") ?? "")
            : "",
        );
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
  function chooseProject(project: Project, namespace?: string) {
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
    const next = namespace ?? (project.id === active?.id ? chosen : "");
    if (next) url.searchParams.set("namespace", next);
    else url.searchParams.delete("namespace");
    setChosen(next);
    history.replaceState(history.state, "", url);
  }
  function chooseNamespace(name: string) {
    setChosen(name);
    const url = new URL(location.href);
    if (active) url.searchParams.set("project", active.id);
    url.searchParams.set("namespace", name);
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
        chosen={chosen}
        chooseNamespace={chooseNamespace}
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
  chosen,
  chooseNamespace,
  refreshProjects,
  projectError,
  projectsLoaded,
}: {
  projects: Project[];
  activeProject?: Project;
  chooseProject: (project: Project, namespace?: string) => void;
  chosen: string;
  chooseNamespace: (namespace: string) => void;
  refreshProjects: () => void;
  projectError: string;
  projectsLoaded: boolean;
}) {
  const [tab, setTab] = useState<Tab>("plan");
  const [projectMode, setProjectMode] = useState<ProjectMode>();
  const [revision, setRevision] = useState(0);
  const [planRevision, setPlanRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [openAsset, setOpenAsset] = useState<string | null>(null);
  const [inspectedAsset, setInspectedAsset] = useState<string | null>(null);
  const [editingAsset, setEditingAsset] = useState<string | null>(null);
  const [planSelection, setPlanSelection] = useState<{ namespace: string; names: string[] } | null>(null);
  const [symbol, setSymbol] = useState("");
  const [sourceTarget, setSourceTarget] = useState<SourceLocation>();
  const [method, setMethod] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState<Creation | null>(null);
  const [createMenu, setCreateMenu] = useState<HTMLElement | null>(null);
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
  const showsNodes = tab !== "source" && tab !== "gened";
  const editing = declarationTab(tab) || tab === "source" || tab === "workflow-edit";
  const aliases = useNodeAliases(showsNodes ? ns : "", !editing);
  const facade = useWorkspace<Facade>(
    ns && (declarationTab(tab) || adding === "registration")
      ? route + "/facade"
      : null,
    revision,
  );
  const plan = useWorkspace<Snapshot | null>(
    ns && tab === "plan" ? route + "/plan" : null,
    revision + planRevision,
  );
  const workflowTab = tab === "workflow" || tab === "workflow-edit";
  const ast = useWorkflowReport(workflowTab ? ns : "", String(revision), tab === "workflow-edit");
  const editPreview = tab === "workflow-edit" && ast.source === "optimized";
  const reportCanvas = tab === "workflow" || editPreview;
  const tree = useMemo(
    () => ast.report && fromReport(ast.report),
    [ast.report],
  );
  const selectedCard = facade.value?.graph?.cards.find(
    (c) => c.id === selected,
  );
  const declaration = facade.value?.graph;
  const openDeclarationAsset = declaration?.cards.find(
    (c): c is FacadeAsset => c.category === "asset" && c.id === openAsset,
  );
  const assets = useMemo(
    () => (plan.value ? planAssets(plan.value) : []),
    [plan.value],
  );
  const facadeDetail = tab === "facade" && declaration?.cards.find(
    (c): c is FacadeAsset => c.category === "asset" && c.label === inspectedAsset,
  );
  const planDetail = tab === "plan" && assets.find((a) => a.name === inspectedAsset);
  const ancestors = useMemo(
    () => consumerAncestors(plan.value?.chains ?? [], selected),
    [plan.value, selected],
  );
  const expanded = useMemo(() => {
    if (planSelection?.namespace !== ns) return [];
    const byName = new Map(assets.map((asset) => [asset.name, asset]));
    return planSelection.names.flatMap((name) => byName.get(name) ?? []);
  }, [assets, ns, planSelection]);
  const view = useMemo(() => {
    if (tab === "facade" && declaration)
      return facadeGraph(declaration, selected, openDeclarationAsset);
    if (tab === "plan" && plan.value?.chains)
      return planGraph(plan.value, ancestors, expanded, assets);
    if (reportCanvas && tree) return workflowView(tree, selected);
    return null;
  }, [
    tab,
    declaration,
    openDeclarationAsset,
    plan.value,
    selected,
    ancestors,
    expanded,
    assets,
    tree,
    reportCanvas,
  ]);
  const searchableNodes = declarationTab(tab) ? declaration?.cards : view?.items;
  const command = useCommand(editing ? "" : ns, revision, () =>
    setRevision((r) => r + 1),
  );
  function saved(namespace: string) {
    command.markSaved(namespace);
    setRevision((r) => r + 1);
  }
  function enterCreatedNamespace(name: string) {
    setSelected("");
    setOpenAsset(null);
    setInspectedAsset(null);
    setEditingAsset(null);
    setPlanSelection(null);
    setSourceTarget(undefined);
    setSearch("");
    setNotice("已创建命名空间 " + name);
    location.hash = "facade";
    setRevision((r) => r + 1);
  }
  const autoCompile =
    !editing && command.result?.namespace === ns && command.result.automatic
      ? command.result
      : null;
  const current = view?.items.find((n) => n.id === selected);
  const reg = (facade.value ?? plan.value)?.registrations.find(
    (r) => r.effect.name === selected,
  )?.effect;
  const bindings =
    plan.value?.bindings.filter((b) => b.effect === selected) ?? [];
  const entry = bindings.find((b) => b.method === method) ?? bindings[0];
  const node =
    tree && flatten(tree).find((n) => JSON.stringify(n.path) === selected);
  const problem =
    projectError ||
    names.error ||
    facade.error ||
    facade.value?.error ||
    plan.error ||
    (workflowTab && ast.error);
  const optimizeBlocked = !ns ? "请先选择命名空间" :
    !activeProject?.sdkReady ? "请先构建项目 SDK" :
    command.result?.running ? "请等待当前命令结束" : "";
  useEffect(() => {
    const read = () => {
      const id = location.hash.slice(1);
      setTab(Object.hasOwn(tabs, id) ? (id as Tab) : "plan");
      if (!id || id === "console")
        history.replaceState(history.state, "", "#plan");
      setOpenAsset(null);
      setInspectedAsset(null);
      if (id !== "facade") setEditingAsset(null);
      setPlanSelection(null);
      setSelected((previous) =>
        previous.startsWith("asset:") ? "" : previous,
      );
      setAdding(null);
      setCreateMenu(null);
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
  function select(id: string, toggle = true) {
    setInspectedAsset(null);
    if (tab === "facade" && id.startsWith("asset:")) {
      const next = toggle && openAsset === id ? "" : id;
      setOpenAsset(next || null);
      setSelected("");
      setMethod("");
      return;
    }
    if (tab === "plan" && id.startsWith("asset:")) {
      toggleAsset(id.slice(6));
      return;
    }
    if (
      !id ||
      (tab === "facade" && !openDeclarationAsset?.producerChain.includes(id))
    )
      setOpenAsset(null);
    setSelected(toggle && id === selected ? "" : id);
    setMethod("");
  }
  function toggleAsset(name: string) {
    setInspectedAsset(null);
    setPlanSelection((previous) => {
      const names = previous?.namespace === ns ? previous.names : [];
      return {
        namespace: ns,
        names: names.includes(name) ? names.filter((selected) => selected !== name) : [...names, name],
      };
    });
    setSelected("");
  }
  function editAsset(contract: string) {
    if (tab !== "facade") location.hash = "facade";
    setEditingAsset(contract);
  }
  return (
    <ThemeProvider theme={theme}>
      <AliasContext.Provider value={aliases}>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="logo" aria-hidden="true" />
            aged donkey
          </div>
          <div className="side-label">工作台</div>
          <nav>
            <a
              href="#facade"
              className={editing ? "chosen" : undefined}
              aria-current={editing ? "page" : undefined}
            >
              <Code2 size={17} /> 业务编辑
            </a>
            <div className={editing ? "analysis-nav" : "analysis-nav chosen"}>
              <a href="#plan" aria-current={editing ? undefined : "page"}>
                <FileCode2 size={17} /> 业务分析
              </a>
              <Tooltip
                describeChild
                enterTouchDelay={0}
                leaveTouchDelay={3000}
                title={
                  autoCompile?.running
                    ? "正在自动编译已保存的业务代码…"
                    : autoCompile?.failed
                      ? "自动编译未完成，可在顶栏打开输出查看原因。"
                      : "进入业务分析时，会自动编译编辑区已保存的改动。"
                }
              >
                <button
                  type="button"
                  className="analysis-help"
                  aria-label="业务分析自动编译说明"
                >
                  <CircleQuestionMark size={16} aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
          </nav>
          <ProjectPanel
            count={list?.length}
            projects={projects}
            active={activeProject}
            onProject={chooseProject}
            blocked={drafts.size > 0 || !!command.result?.running}
            openDialog={setProjectMode}
          />
          <div className="names">
            {list?.map((n) => (
              <button
                key={n}
                className={n === ns ? "current" : ""}
                onClick={() => {
                  chooseNamespace(n);
                  setSelected("");
                  setOpenAsset(null);
                  setInspectedAsset(null);
                  setEditingAsset(null);
                  setPlanSelection(null);
                  setSymbol("");
                  setSourceTarget(undefined);
                  setAdding(null);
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
          <footer className="side-foot">
            支持静态分析的代数效应 EDSL
            <br />以 GHC 为编译后端
          </footer>
        </aside>
        <main>
          <header className="topbar">
            <div className="breadcrumb">
              <FolderCode size={16} />
              {activeProject?.name ?? "工作区"}
              <ChevronRight size={14} />
              <b>{ns || "选择命名空间"}</b>
              <ChevronRight size={14} />
              {editing ? "业务编辑" : "业务分析"}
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
                    const value = e.target.value;
                    const matches = searchableNodes?.filter(n => nodeLabel(n, aliases.nameFor) === value);
                    const n = searchableNodes?.find(n => n.label === value) ??
                      (matches?.length === 1 ? matches[0] : undefined);
                    if (n) {
                      if (tab === "facade") select(n.id, false);
                      else setSelected(n.id);
                    }
                  }}
                />
              )}
              <datalist id="node-names">
                {searchableNodes?.map((n) => (
                  <option key={n.id} value={n.label} label={nodeLabel(n, aliases.nameFor)} />
                ))}
              </datalist>
              {showsNodes && (
                <Tooltip title={aliases.failed ? "别名读取失败，正在重试" : aliases.enabled ? "切换为注册名" : "显示节点的中文别名"}>
                  <Button size="small" aria-label="翻译节点名称" aria-pressed={aliases.enabled}
                    variant={aliases.enabled ? "contained" : "text"}
                    startIcon={<Languages size={16} />} onClick={aliases.toggle}>翻译</Button>
                </Tooltip>
              )}
              {showsNodes && ns && <TranslationButton key={ns} namespace={ns} refresh={aliases.refresh} />}
              {editing && tab !== "workflow-edit" && (
                <>
                  <Button
                    size="small"
                    variant="contained"
                    disabled={
                      !activeProject || !!drafts.size || command.result?.running
                    }
                    startIcon={<Plus size={15} />}
                    onClick={(e) => setCreateMenu(e.currentTarget)}
                  >
                    新建
                  </Button>
                  <Menu
                    anchorEl={createMenu}
                    open={!!createMenu}
                    onClose={() => setCreateMenu(null)}
                  >
                    {(Object.keys(creationLabels) as Creation[])
                      .map((k) => (
                        <MenuItem
                          key={k}
                          disabled={
                            !ns ||
                            !activeProject?.sdkReady ||
                            (k === "registration" &&
                              facade.value?.editable === false)
                          }
                          onClick={() => {
                            setCreateMenu(null);
                            setAdding(k);
                          }}
                        >
                          {creationLabels[k]}
                        </MenuItem>
                      ))}
                  </Menu>
                </>
              )}
              {workflowTab && (
                <Tooltip describeChild title={editPreview ? "返回手写图" : optimizeBlocked || "优化已保存的 Workflow"}>
                  <span>
                    <Button
                      size="small"
                      variant={editPreview ? "outlined" : "text"}
                      aria-pressed={tab === "workflow-edit" ? editPreview : undefined}
                      loading={!!ast.busy}
                      disabled={!editPreview && !!optimizeBlocked}
                      onClick={editPreview ? ast.closePreview : ast.optimize}
                    >
                      优化
                    </Button>
                  </span>
                </Tooltip>
              )}
              <Button
                size="small"
                disabled={!ns || command.result?.running || ast.busy}
                startIcon={<Hammer size={15} />}
                onClick={() => command.start(ns, "compile")}
              >
                编译
              </Button>
              <Button
                size="small"
                disabled={!ns || command.result?.running || ast.busy}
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
            {reportCanvas &&
              ast.report?.diagnostics.map((d, i) => (
                <Alert severity="warning" key={i}>
                  {d}
                </Alert>
              ))}
            {ns && tab === "workflow-edit" && !editPreview ? (
              <WorkflowEditor key={ns} namespace={ns} refresh={revision}
                blocked={drafts.size ? "请先保存或撤销手写源码草稿。" : command.result?.running || ast.busy ? "命令执行中，结束后可编辑。" : !activeProject?.sdkReady ? "请先构建项目 SDK，再校验并保存。" : ""}
                saved={(files) => { setNotice("已保存 " + files.join("、")); saved(ns); }} />
            ) : ns && (tab === "source" || tab === "gened") ? (
              <SourcePanel
                key={ns + tab}
                namespace={ns}
                generated={tab === "gened"}
                refresh={revision}
                symbol={tab === "gened" ? symbol : ""}
                target={tab === "source" ? sourceTarget : undefined}
                drafts={drafts}
                onDraft={updateDraft}
                onSaved={() => saved(ns)}
              />
            ) : tab === "cards" && facade.value?.graph ? (
              <FacadeCards
                registrations={facade.value.registrations}
                graph={facade.value.graph}
                selected={selected}
                select={select}
                search={search}
                openFile={setSourceTarget}
                namespace={ns} onSaved={() => saved(ns)} busy={!!drafts.size || !!command.result?.running}
              />
            ) : view ? (
              <div
                className={
                  reportCanvas
                    ? "workflow-workspace"
                    : "console-workspace"
                }
              >
                <div className="chain-canvas">
                  <Graph
                    key={`${ns}/${tab}/${reportCanvas && ast.source === "optimized" ? "optimized" : "base"}`}
                    view={view}
                    selected={selected}
                    selectLinks={!reportCanvas}
                    fitThroughFirstAssetRow={tab === "facade"}
                    selectedAssetCount={tab === "plan" ? expanded.length : 0}
                    onSelect={select}
                    onInspectAsset={tab === "facade" || tab === "plan" ? setInspectedAsset : undefined}
                    search={search}
                  />
                  {(facadeDetail || planDetail || (current && current.kind !== "Asset")) && <GraphInspector
                    title={facadeDetail || planDetail ? "资产详情" : tabs[tab]}
                    close={() => { setInspectedAsset(null); setSelected(""); }}
                  >
                    {!facadeDetail && !planDetail && current && current.kind !== "Asset" && (
                      <>
                        <div className="inspect-head">
                          <small>{current.kind}</small>
                          <h2 title={current.label}>{nodeLabel(current, aliases.nameFor)}</h2>
                          {reportCanvas && node && (
                            <>
                              <code>AST [{node.path.join(", ")}]</code>
                              {!!node.branchNames?.length && (
                                <div>
                                  所属分支
                                  {node.branchNames.map((n) => (
                                    <div key={n}>
                                      <code>{n}</code>
                                    </div>
                                  ))}
                                </div>
                              )}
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
                        {((reportCanvas && node?.effect) || (tab === "plan" && reg)) && (
                          <NodeMetadata namespace={ns} name={reportCanvas ? node!.effect! : reg!.name} />
                        )}
                        {tab === "workflow" && node?.effect && (
                          <WorkflowConsumer
                            route={route}
                            effect={node.effect}
                            revision={revision + planRevision}
                          />
                        )}
                        {reg &&
                          selectedCard?.category === "effect" &&
                          facade.value?.graph && (
                            <DeclarationDetails
                              card={selectedCard}
                              effect={reg}
                              graph={facade.value.graph}
                              openFile={setSourceTarget}
                              namespace={ns} onSaved={() => saved(ns)} busy={!!drafts.size || !!command.result?.running}
                            />
                          )}
                        {tab === "plan" && plan.value && (
                          <div className="inspect-group">
                            <h3>方法调用关系</h3>
                            <small>
                              {new Date(plan.value.analyzedAt).toLocaleString()}{" "}
                              · Generated/Prototype.hs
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
                            {entry && (
                              <MethodCards
                                data={plan.value}
                                entry={entry.method}
                                openSource={setSymbol}
                              />
                            )}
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
                      </>
                    )}
                    {facadeDetail && facade.value && (
                      <DeclarationAssetDetails
                        asset={facadeDetail}
                        facade={facade.value}
                        select={(id) => select(id, false)}
                        openFile={setSourceTarget}
                        namespace={ns}
                        onEdit={() => editAsset(facadeDetail.label)}
                        editDisabled={!!drafts.size || !!command.result?.running}
                      />
                    )}
                    {planDetail && plan.value && (
                      <PlanAssetDetails asset={planDetail} snapshot={plan.value}
                        onEdit={() => editAsset(planDetail.name)}
                        editDisabled={!!drafts.size || !!command.result?.running} />
                    )}
                  </GraphInspector>}
                </div>
                {tab === "plan" && (
                  <PlanAssetPanel
                    assets={assets}
                    ancestors={ancestors}
                    expanded={expanded}
                    toggle={toggleAsset}
                    inspect={setInspectedAsset}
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
                    ast.state === "stale" ? "工作流报告已过期" : "尚无工作流报告"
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
          {projectMode && (
            <ProjectDialog
              key={projectMode}
              mode={projectMode}
              active={activeProject}
              close={() => setProjectMode(undefined)}
              onProject={(project, name) => {
                chooseProject(project, name);
                if (name) enterCreatedNamespace(name);
              }}
              onNamespace={(name) => {
                chooseNamespace(name);
                command.markSaved(name);
                enterCreatedNamespace(name);
              }}
            />
          )}
          {adding === "registration" && facade.value && (
            <RegistrationDialog
              data={facade.value}
              onClose={() => setAdding(null)}
              onCreated={(name) => {
                setAdding(null);
                setSelected(name);
                setNotice("注册已保存。");
                saved(ns);
              }}
            />
          )}
          {editingAsset && ns && tab === "facade" && (
            <AssetEditDialog key={ns + "/" + editingAsset} contract={editingAsset} ns={ns}
              close={() => setEditingAsset(null)}
              saved={(files) => {
                setInspectedAsset(editingAsset);
                setEditingAsset(null);
                setNotice("已保存 " + files.join("、"));
                saved(ns);
              }} />
          )}
          {adding && adding !== "registration" && ns && (
            <AuthoringDialog
              key={ns + adding}
              kind={adding}
              ns={ns}
              close={() => setAdding(null)}
              saved={(files) => {
                setAdding(null);
                setNotice("已保存 " + files.join("、"));
                saved(ns);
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
      </AliasContext.Provider>
    </ThemeProvider>
  );
}
