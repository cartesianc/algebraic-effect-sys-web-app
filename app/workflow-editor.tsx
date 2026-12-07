import { useMemo, useState, type FormEvent } from "react";
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Popover,
  TextField,
} from "@mui/material";
import { Graph } from "./graph";
import { CodexHandlerButton } from "./codex-handler";
import { NodeMetadata } from "./node-metadata";
import { useEffectName } from "./node-aliases";
import { handlerRoles, workflowKindLabels } from "./console-model";
import { workflowView } from "./chain-view";
import type { Effect, Workflow } from "./console-model";
import { request, useNamespaceBase, useWorkspace } from "./workspace-api";

type SourceNode = {
  kind: Workflow["kind"];
  name?: string;
  target?: string;
  effect?: string;
  expression?: string;
  children: SourceNode[];
};
type Branch = { id: string; label: string; name?: string };
type Document = { tree: SourceNode; revision: string };

function sourceCanvas(root: SourceNode) {
  const branches = new Map<string, Branch[]>();
  const captions = new Map<string, string>();
  function visit(
    node: SourceNode,
    path: number[],
    parents: Branch[],
  ): Workflow {
    let enclosing = parents;
    if (node.target) {
      const label = node.name
        ? node.name + " · " + workflowKindLabels[node.kind]
        : workflowKindLabels[node.kind] + " [" + path.join(", ") + "]";
      enclosing = [...parents, { id: node.target, label, name: node.name }];
    }
    if (!path.length) branches.set("main", enclosing);
    const id = JSON.stringify(path);
    branches.set(id, enclosing);
    if (node.kind === "Node" || !node.children.length) {
      const named = enclosing.findLast((b) => b.name)?.name;
      captions.set(
        id,
        node.expression
          ? "手写表达式"
          : [named, enclosing.at(-1)?.label.split(" · ").at(-1)]
              .filter(Boolean)
              .join(" · "),
      );
      return {
        kind: "Node",
        path,
        effect: node.effect ?? node.expression ?? "空分支",
        children: [],
      };
    }
    return {
      kind: node.kind,
      path,
      children: node.children.map((n, i) => visit(n, [...path, i], enclosing)),
    };
  }
  const view = workflowView(visit(root, [], []), null, true);
  for (const item of view.items)
    item.caption = captions.get(item.id) || item.caption;
  return { view, branches };
}

type Operation = "append" | "append_branch" | "name";
function BranchForm({
  branches,
  namespace, leafEffect,
  route,
  revision,
  saved,
  close,
}: {
  branches: Branch[];
  namespace: string;
  leafEffect?: string;
  route: string;
  revision: string;
  saved: (files: string[]) => void;
  close: () => void;
}) {
  const base = useNamespaceBase();
  const nameFor = useEffectName();
  const [index, setIndex] = useState(branches.length - 1);
  const [action, setAction] = useState<Operation>("append");
  const [composition, setComposition] = useState("chain");
  const [effects, setEffects] = useState([""]);
  const [name, setName] = useState("");
  const [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const options = useWorkspace<{ revision: string; effects: Effect[] }>(
    action === "name" && !leafEffect ? null : route,
    0,
  );
  const entries = options.value?.effects.filter((e) =>
    ["Excu", "Scoped"].includes(e.typing.kind),
  );
  const selectedEffect = entries?.find(e => e.name === leafEffect);
  const stale = options.value && options.value.revision !== revision;
  const branch = branches[index];
  const naming = action === "name";
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || stale) return;
    setBusy(true);
    setError("");
    try {
      const result = await request<{ files: string[] }>(base + route, {
        method: "POST",
        headers: { "Content-Type": "application/json", "If-Match": revision },
        body: JSON.stringify({
          kind: "workflow",
          target: branch.id,
          action,
          effects: naming
            ? []
            : action === "append"
              ? effects.slice(0, 1)
              : effects,
          composition: action === "append_branch" ? composition : "chain",
          name: action === "append" ? "" : name.trim(),
          separate: action !== "append" && separate,
        }),
      });
      saved(result.files);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <form
      className="workflow-branch-form"
      aria-label="编辑 Workflow 分支"
      onSubmit={submit}
    >
      <fieldset disabled={busy}>
        <legend>编辑分支</legend>
        {selectedEffect && handlerRoles.filter(r => r in selectedEffect.typing).map(role => (
          <div className="branch-effect" key={role}>
            <small>{role} · {selectedEffect.typing[role] || "未绑定"}</small>
            <CodexHandlerButton namespace={namespace} effect={selectedEffect.name} method={selectedEffect.typing[role]}
              role={role} disabled={busy || !!stale} onSaved={saved} />
          </div>
        ))}
        <div className="branch-path" aria-label="该节点所属分支">
          {branches.map((b, i) => (
            <button
              key={b.id}
              type="button"
              aria-pressed={i === index}
              onClick={() => {
                setIndex(i);
                setError("");
                if (b.name && naming) setAction("append");
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
        <code>{branch.id.split(":")[0]}</code>
        <div className="branch-actions">
          {(
            [
              ["append", "添加节点"],
              ["append_branch", "新建分支"],
              ["name", "为分支命名"],
            ] as const
          )
            .filter(([kind]) => kind !== "name" || !branch.name)
            .map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                aria-pressed={kind === action}
                onClick={() => {
                  setAction(kind);
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
        </div>
        {action === "append_branch" && (
          <TextField
            select
            label="组合方式"
            size="small"
            value={composition}
            onChange={(e) => setComposition(e.target.value)}
          >
            {(["Chain", "Parallel", "Alternative", "Lifelong"] as const).map((kind) => (
              <MenuItem key={kind} value={kind.toLowerCase()}>
                {workflowKindLabels[kind]}
              </MenuItem>
            ))}
          </TextField>
        )}
        {!naming &&
          (action === "append" ? effects.slice(0, 1) : effects).map(
            (effect, i) => (
              <div className="branch-effect" key={i}>
                <TextField
                  select
                  required
                  fullWidth
                  size="small"
                  label={"Effect" + (action === "append" ? "" : " " + (i + 1))}
                  value={effect}
                  onChange={(e) =>
                    setEffects(
                      effects.map((v, j) => (i === j ? e.target.value : v)),
                    )
                  }
                >
                  {(entries ?? []).map((e) => (
                    <MenuItem key={e.name} value={e.name} title={e.name}>
                      {nameFor(e.name)}
                    </MenuItem>
                  ))}
                </TextField>
                {action === "append_branch" && effects.length > 1 && (
                  <Button
                    size="small"
                    onClick={() =>
                      setEffects(effects.filter((_, j) => i !== j))
                    }
                  >
                    移除
                  </Button>
                )}
              </div>
            ),
          )}
        {action === "append_branch" && (
          <Button size="small" onClick={() => setEffects([...effects, ""])}>
            添加下一个节点
          </Button>
        )}
        {action !== "append" && (
          <>
            <TextField
              size="small"
              label={naming || separate ? "分支名" : "分支名（可选）"}
              required={naming || separate}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={separate}
                  onChange={(e) => setSeparate(e.target.checked)}
                />
              }
              label="保存为独立 Workflow 模块"
            />
          </>
        )}
        {((!naming && !entries?.length) || stale || options.error || error) && (
          <Alert severity={error || options.error ? "error" : "info"}>
            {error ||
              options.error ||
              (stale
                ? "源码已更新，请刷新画布。"
                : entries
                  ? "当前没有可选的 Workflow 入口。"
                  : "正在读取已注册的 Effect…")}
          </Alert>
        )}
        <div className="branch-buttons">
          <Button onClick={close} disabled={busy}>
            取消
          </Button>
          <Button
            variant="contained"
            type="submit"
            disabled={
              busy ||
              !!stale ||
              (!naming &&
                (!entries?.length ||
                  !effects[0] ||
                  (action === "append_branch" && effects.some((e) => !e))))
            }
          >
            {busy ? "SDK 校验中…" : "校验并保存"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function WorkflowEditor({
  namespace,
  refresh,
  blocked,
  saved,
}: {
  namespace: string;
  refresh: number;
  blocked: string;
  saved: (files: string[]) => void;
}) {
  const route = "/" + encodeURIComponent(namespace);
  const doc = useWorkspace<Document>(route + "/facade/workflow", refresh);
  const graph = useMemo(
    () => doc.value && sourceCanvas(doc.value.tree),
    [doc.value],
  );
  const [open, setOpen] = useState<{
    id: string;
    anchor: Element;
    revision: string;
  }>();
  if (doc.error) return <Alert severity="error">{doc.error}</Alert>;
  if (!doc.value || !graph)
    return <div className="loading">正在读取手写 Workflow…</div>;
  const branches = open && graph.branches.get(open.id);
  const leaf = graph.view.items.find(item => item.id === open?.id);
  return (
    <div className="workflow-workspace">
      <div className="chain-canvas">
        <Graph
          view={graph.view}
          selected={null}
          selectLinks={false}
          search=""
          onSelect={() => setOpen(undefined)}
          onEdit={(id, anchor) =>
            setOpen({ id, anchor, revision: doc.value!.revision })
          }
        />
        {open && open.revision === doc.value.revision && (
          <Popover
            open
            anchorEl={open.anchor}
            onClose={() => setOpen(undefined)}
            anchorOrigin={{ vertical: "center", horizontal: "right" }}
            transformOrigin={{ vertical: "center", horizontal: "left" }}
          >
            {leaf && leaf.caption !== "手写表达式" && leaf.label !== "空分支" &&
              <NodeMetadata namespace={namespace} name={leaf.label} />}
            {blocked || !branches?.length ? (
              <Alert severity="info">
                {blocked || "这个表达式由手写代码构造，可在手写源码页修改。"}
              </Alert>
            ) : (
              <BranchForm
                key={open.id}
                namespace={namespace}
                leafEffect={leaf?.label}
                route={route + "/authoring"}
                revision={open.revision}
                branches={branches}
                close={() => setOpen(undefined)}
                saved={(files) => {
                  setOpen(undefined);
                  saved(files);
                }}
              />
            )}
          </Popover>
        )}
      </div>
    </div>
  );
}
