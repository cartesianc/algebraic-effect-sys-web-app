"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  TextField,
  ThemeProvider,
  Tooltip,
  createTheme,
} from "@mui/material";
import {
  ArrowRight,
  Boxes,
  Braces,
  ChevronRight,
  CircleDot,
  Code2,
  FileCode2,
  Hammer,
  Play,
  Plus,
  X,
  FolderCode,
  GitBranch,
  GitFork,
  Layers3,
  PanelRight,
  RefreshCw,
  Search,
  Terminal,
} from "lucide-react";
import { Graph } from "./graph";
import {
  chainDemands,
  chainIndex,
  consumerSelection,
  consoleView,
  workflowView,
} from "./chain-view";
import { AssetPanel } from "./asset-panel";
import { CommandOutput, useCommand } from "./command-panel";
import { RegistrationDialog } from "./registration-dialog";
import { flatten, styleOf, type Effect, type Snapshot } from "./console-model";

const emptyPath: Effect[] = [];

const theme = createTheme({
  palette: { primary: { main: "#117a66" } },
  typography: {
    fontFamily: "Inter, 'Segoe UI', 'Microsoft YaHei', sans-serif",
  },
  shape: { borderRadius: 8 },
});
async function get<T>(route: string, signal: AbortSignal): Promise<T> {
  const r = await fetch("/api/v1/console/namespaces" + route, {
    signal,
    cache: "no-store",
  });
  if (!r.ok) throw Error(`FastAPI 请求失败（${r.status}）`);
  return r.json();
}
function Badge({ kind }: { kind: string }) {
  const [, color, background] = styleOf(kind);
  return (
    <Chip
      label={kind}
      size="small"
      sx={{
        color,
        background,
        height: 22,
        fontFamily: "monospace",
        fontSize: 11,
        fontWeight: 700,
      }}
    />
  );
}
function Inspector({
  data,
  workflow,
  selected,
  select,
  openEffect,
}: {
  data: Snapshot;
  workflow: boolean;
  selected: string;
  select: (id: string) => void;
  openEffect: (id: string) => void;
}) {
  const allNodes = flatten(data.workflow);
  const ast = allNodes.find((n) => JSON.stringify(n.path) === selected);
  const effectName = workflow ? ast?.effect : selected;
  const effect = data.registrations.find(
    (row) => row.effect.name === effectName,
  )?.effect;
  const bindings = data.bindings.filter((b) => b.effect === effectName);
  const related = data.references.filter(
    (r) => r.from === effectName || r.to === effectName,
  );
  if (!effect && !ast) return null;
  return (
    <aside className="inspector">
      <div className="panel-bar">
        <strong>
          <PanelRight size={17} /> {workflow ? "节点详情" : "注册详情"}
        </strong>
        <IconButton
          aria-label="关闭详情"
          size="small"
          onClick={() => select("")}
        >
          <X size={16} />
        </IconButton>
      </div>
      <div className="inspect-head">
        <Badge kind={workflow ? (ast?.kind ?? "Node") : effect!.typing.kind} />
        <h2>{effect?.name ?? ast?.kind}</h2>
        <span className="mono muted">
          {data.namespace}.{workflow ? "AST" : "Effects"}
        </span>
      </div>
      {workflow && ast && (
        <div className="inspect-group">
          <h3>挂载位置</h3>
          <code>[{ast.path.join(", ")}]</code>
          {ast.effect && (
            <Button
              size="small"
              onClick={() => openEffect(ast.effect!)}
              endIcon={<ArrowRight size={14} />}
            >
              查看注册
            </Button>
          )}
        </div>
      )}
      {effect && (
        <>
          <div className="inspect-group">
            <h3>注册契约</h3>
            <dl>
              <dt>Input</dt>
              <dd>{effect.input}</dd>
              {effect.typing.asset && (
                <>
                  <dt>Asset</dt>
                  <dd>
                    {effect.typing.asset.contract}{" "}
                    <small>@{effect.typing.asset.type}</small>
                  </dd>
                </>
              )}
              <dt>Demands</dt>
              <dd>
                {effect.demands.length
                  ? effect.demands.map((d, i) => (
                      <span className="demand" key={i}>
                        {d.access} {d.contract}
                      </span>
                    ))
                  : "—"}
              </dd>
            </dl>
          </div>
          <div className="inspect-group">
            <h3>
              <Code2 size={14} /> Handler <em>{bindings.length}</em>
            </h3>
            {bindings.length ? (
              bindings.map((b) => (
                <div className="handler" key={b.method}>
                  <strong>{b.handler}</strong>
                  <small>{b.method}</small>
                  <pre tabIndex={0}>{b.source ?? "尚无手写方法体"}</pre>
                </div>
              ))
            ) : (
              <p>无 Handler 绑定</p>
            )}
          </div>
          {!workflow && related.length > 0 && (
            <div className="inspect-group">
              <h3>
                直接方法引用 <em>{related.length}</em>
              </h3>
              {related.map((r) => (
                <div className="reference" key={r.caller + "→" + r.callee}>
                  {r.caller}
                  <ArrowRight size={12} />
                  {r.callee}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
export default function Home() {
  const command = useCommand();
  const [names, setNames] = useState<string[]>([]),
    [ns, setNs] = useState(""),
    [data, setData] = useState<Snapshot | null>(null);
  const [workflow, setWorkflow] = useState(false),
    [selected, setSelected] = useState<string | null>(null);
  const [reload, setReload] = useState(0),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    get<string[]>("", c.signal)
      .then((list) => {
        setNames(list);
        setReady(true);
        setNs((n) =>
          list.includes(n)
            ? n
            : list.includes("LinesDemo")
              ? "LinesDemo"
              : (list[0] ?? ""),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [reload]);
  useEffect(() => {
    if (!ns) return;
    const c = new AbortController();
    get<Snapshot>("/" + encodeURIComponent(ns), c.signal)
      .then((s) => {
        setData(s);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [ns, reload]);
  const active = data?.namespace === ns ? data : null;
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedAsset, setExpandedAsset] = useState<string | null>(null);
  const [chainPick, setChainPick] = useState<string | null>(null);
  const index = useMemo(() => (active ? chainIndex(active) : null), [active]);
  const { path, choices } = useMemo(
    () => consumerSelection(index, chainPick),
    [index, chainPick],
  );
  const demands = useMemo(() => chainDemands(path), [path]);
  const producer =
    index?.assets.find((a) => a.id === expandedAsset)?.chain ?? emptyPath;
  const view = useMemo(() => {
    if (!active || !index) return null;
    return workflow
      ? workflowView(active.workflow, selected)
      : consoleView(index, path, producer);
  }, [active, index, workflow, selected, path, producer]);
  const selectItem = (id: string) => {
    if (workflow) {
      setSelected(id && id !== selected ? id : null);
      return;
    }
    const next = id && id !== selected ? id : null;
    setSelected(next);
    if (!index?.consumers.has(id) && producer.some((e) => e.name === id))
      return;
    setChainPick(next && index?.consumers.has(next) ? next : null);
  };
  const allNodes = active && workflow ? flatten(active.workflow) : [];
  const entries = workflow
    ? (view?.items ?? []).map((n) => ({
        id: n.id,
        label: `${n.label}  ${n.id}`,
      }))
    : [
        ...(index?.assets ?? []).map((a) => ({
          id: a.id,
          label: a.contract + " · 资产",
        })),
        ...(active?.registrations ?? []).map(({ effect }) => ({
          id: effect.name,
          label: effect.name,
        })),
      ];
  const stats = active
    ? workflow
      ? ([
          [GitFork, "AST 节点", allNodes.length],
          [GitBranch, "组合", allNodes.filter((n) => !n.effect).length],
          [CircleDot, "挂载", allNodes.filter((n) => n.effect).length],
        ] as const)
      : ([
          [Boxes, "注册", active.registrations.length],
          [GitBranch, "消费链", index!.chains.size],
          [Layers3, "资产", index!.assets.length],
          [
            Code2,
            "Handler",
            new Set(active.bindings.map((b) => b.handler)).size,
          ],
        ] as const)
    : [];
  const showPanel = useCallback((next: boolean, effect: string | null = null) => {
    setSearch("");
    setChainPick(effect);
    setExpandedAsset(null);
    setWorkflow(next);
    setSelected(effect);
    setAdding(false);
  }, []);
  useEffect(() => {
    function readPanel() {
      const hash = window.location.hash;
      if (!hash) window.history.replaceState(window.history.state, "", "#console");
      showPanel(hash === "#workflow");
    }
    readPanel();
    window.addEventListener("hashchange", readPanel);
    return () => window.removeEventListener("hashchange", readPanel);
  }, [showPanel]);
  const refresh = () => {
    setError("");
    setChainPick(null);
    setSelected(null);
    setExpandedAsset(null);
    setData(null);
    setReady(false);
    setReload((r) => r + 1);
  };
  return (
    <ThemeProvider theme={theme}>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="logo">
              <Layers3 size={25} />
            </div>
            Effect Studio
          </div>
          <div className="side-label">工作台</div>
          <nav>
            {[
              { Icon: Terminal, label: "Console", ast: false },
              { Icon: GitBranch, label: "Workflow", ast: true },
            ].map(({ Icon, label, ast }) => (
              <a
                key={label}
                href={ast ? "#workflow" : "#console"}
                aria-current={workflow === ast ? "page" : undefined}
                className={workflow === ast ? "chosen" : ""}
              >
                <Icon size={17} />
                {label}
              </a>
            ))}
          </nav>
          <div className="side-label projects">
            命名空间 <em>{names.length}</em>
          </div>
          <div className="names">
            {names.map((n) => (
              <button
                key={n}
                className={ns === n ? "current" : ""}
                onClick={() => {
                  setSearch("");
                  setChainPick(null);
                  setExpandedAsset(null);
                  setNs(n);
                  setSelected(null);
                  setError("");
                }}
              >
                <FolderCode size={15} />
                {n}
                {ns === n && <i />}
              </button>
            ))}
          </div>
          <div className="side-foot">
            <Braces size={17} /> Haskell EDSL
          </div>
        </aside>
        <main>
          <header className="topbar">
            <div className="breadcrumb" aria-label="当前位置">
              <FolderCode size={16} />
              <span>工作区</span>
              <ChevronRight size={12} />
              <b>{ns || "选择命名空间"}</b>
              {ns && (
                <>
                  <ChevronRight size={12} />
                  <FileCode2 size={14} />
                  <b>{workflow ? "AST.hs" : "Effects.hs"}</b>
                </>
              )}
            </div>
            <div className="bar-stats">
              {stats.map(([Icon, label, count]) => (
                <span key={label}>
                  <Icon size={14} />
                  {label}
                  <b>{count}</b>
                </span>
              ))}
            </div>
            <div className="bar-tools">
              {active && (
                <Autocomplete
                  options={entries}
                  size="small"
                  value={null}
                  inputValue={search}
                  onInputChange={(_, value, reason) => {
                    if (reason !== "reset") setSearch(value);
                  }}
                  onChange={(_, item) => {
                    if (item?.id.startsWith("asset:")) {
                      requestAnimationFrame(() =>
                        document.getElementById(item.id)?.focus(),
                      );
                    } else if (item) selectItem(item.id);
                    setSearch("");
                  }}
                  popupIcon={<Search size={14} />}
                  className="node-search"
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder={workflow ? "查找节点" : "注册 / 资产"}
                      slotProps={{
                        ...params.slotProps,
                        htmlInput: {
                          ...params.slotProps?.htmlInput,
                          "aria-label": "搜索图节点",
                        },
                      }}
                    />
                  )}
                />
              )}
              {active && !workflow && (
                <Button
                  className="add-button"
                  variant="contained"
                  disableElevation
                  size="small"
                  startIcon={<Plus size={16} />}
                  onClick={() => setAdding(true)}
                >
                  添加注册
                </Button>
              )}
              {active && (
                <>
                  <Button
                    size="small"
                    disabled={command.result?.running}
                    onClick={() => command.start(ns, "compile")}
                    startIcon={<Hammer size={15} />}
                  >
                    编译
                  </Button>
                  <Button
                    size="small"
                    disabled={command.result?.running}
                    onClick={() => command.start(ns, "run")}
                    startIcon={<Play size={15} />}
                  >
                    执行
                  </Button>
                </>
              )}
              {command.result && !command.open && (
                <IconButton
                  size="small"
                  aria-label="打开输出"
                  onClick={() => command.setOpen(true)}
                >
                  <Terminal size={16} />
                </IconButton>
              )}
              <Tooltip
                title={
                  active
                    ? `刷新快照 · ${new Date(active.analyzedAt).toLocaleString("zh-CN")}`
                    : "刷新快照"
                }
              >
                <IconButton
                  size="small"
                  onClick={refresh}
                  aria-label="刷新快照"
                >
                  <RefreshCw size={16} />
                </IconButton>
              </Tooltip>
              <span
                className={`connection ${error ? "offline" : ready ? "online" : ""}`}
                role="img"
                aria-label={
                  error ? "连接异常" : ready ? "FastAPI 已连接" : "正在连接"
                }
                title={
                  error ? "连接异常" : ready ? "FastAPI 已连接" : "正在连接"
                }
              />
            </div>
          </header>
          <section
            className="canvas"
            aria-label={workflow ? "Workflow AST" : "Effect graph"}
          >
            {error ? (
              <Alert
                severity="error"
                action={<Button onClick={refresh}>重试</Button>}
              >
                {error}
              </Alert>
            ) : active && view && index ? (
              <>
                <div
                  className={
                    workflow ? "workflow-workspace" : "console-workspace"
                  }
                >
                  <div
                    className="chain-canvas"
                    role="region"
                    aria-label={workflow ? "Workflow" : "Effect 链画布"}
                  >
                    <Graph
                      key={JSON.stringify([
                        active.namespace,
                        active.analyzedAt,
                        workflow,
                      ])}
                      view={view}
                      producer={workflow ? emptyPath : producer}
                      selectLinks={!workflow}
                      selected={selected}
                      onSelect={selectItem}
                      search={search}
                    />
                    {selected && (
                      <Inspector
                        data={active}
                        workflow={workflow}
                        selected={selected}
                        select={setSelected}
                        openEffect={(id) => {
                          window.history.pushState(null, "", "#console");
                          showPanel(false, id);
                        }}
                      />
                    )}
                  </div>
                  {!workflow && (
                    <AssetPanel
                      index={index}
                      selection={path.at(-1)?.name ?? null}
                      choices={choices}
                      demands={demands}
                      expanded={expandedAsset}
                      onExpand={(id) => {
                        setExpandedAsset((open) => (open === id ? null : id));
                        setSelected(null);
                      }}
                      onChain={(name) => {
                        setChainPick(name);
                        setSelected(name);
                      }}
                      onInspect={setSelected}
                    />
                  )}
                </div>
                {adding && (
                  <RegistrationDialog
                    data={active}
                    onClose={() => setAdding(false)}
                    onCreated={(updated, name) => {
                      setData(updated);
                      setChainPick(null);
                      setExpandedAsset(null);
                      setSelected(name);
                      setSearch("");
                      setAdding(false);
                    }}
                  />
                )}
              </>
            ) : ready && !names.length ? (
              <Alert severity="info">
                尚无分析快照。使用后端 snapshot 命令发布命名空间后刷新。
              </Alert>
            ) : (
              <div className="loading">
                <CircularProgress size={24} /> 正在加载分析快照…
              </div>
            )}
          </section>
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
