"use client";

import { useMemo, useState } from "react";
import { Tooltip } from "@mui/material";
import {
  ReactFlow,
  Background,
  BaseEdge,
  Controls,
  Handle,
  MarkerType,
  Panel,
  Position,
  useReactFlow,
  ViewportPortal,
  type Node,
  type NodeProps,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { ChevronDown, Info, Pencil, Shield } from "lucide-react";
import { styleOf, workflowKindLabels } from "./console-model";
import { nodeLabel, useEffectName } from "./node-aliases";
import { CardLock } from "./node-metadata";
import {
  cardHeight,
  cardWidth,
  expandedCardHeight,
  hangingWidth,
  scopeBraceDepth,
  scopeTitleHeight,
  type FacadePort,
  type GraphLink,
  type GraphView,
} from "./chain-view";

type CardData = {
  label: string;
  registeredName?: string;
  cardKey?: string;
  kind: string;
  caption: string;
  active?: boolean;
  dim?: boolean;
  shared?: boolean;
  production?: boolean;
  inChain?: boolean;
  assetSelected?: boolean;
  pairedWith?: string;
  ports: string[];
  facadePorts?: (FacadePort & { type: "source" | "target" })[];
  detail?: string;
  editing?: boolean;
  inspectAsset?: (contract: string) => void;
};
type CardNode = Node<CardData, "effect" | "entry">;
type HangingNode = Node<
  Pick<NonNullable<GraphView["hanging"]>[number], "mounts">,
  "hanging"
>;
type CanvasNode =
  CardNode | HangingNode | Node<Record<string, never>, "junction">;
function GraphCard({ data, type, id }: NodeProps<CardNode>) {
  const interactive = type === "effect" || data.editing;
  const [Icon, color, bg] = styleOf(data.kind);
  return (<>
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={data.editing ? "编辑 " + data.label + " 所在分支" : interactive ? data.label : undefined}
      aria-expanded={interactive && data.assetSelected === undefined ? data.active : undefined}
      aria-pressed={data.assetSelected}
      onKeyDown={(event) => {
        if (interactive && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
      className={`graph-card ${data.active ? "active" : ""} ${data.dim ? "dim" : ""} ${data.production ? "producer" : ""} ${data.shared ? "shared" : ""} ${data.inChain ? "in-chain" : ""}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={false}
        style={{
          visibility: data.ports.includes("target") ? "visible" : "hidden",
        }}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        style={{
          visibility: data.ports.includes("source") ? "visible" : "hidden",
        }}
      />
      {(
        [
          ["right", "source", Position.Right],
          ["left", "target", Position.Left],
          ["source-left", "source", Position.Left],
          ["target-right", "target", Position.Right],
        ] as const
      ).map(([id, type, position]) => (
        <Handle
          key={id}
          id={id}
          type={type}
          position={position}
          isConnectable={false}
          style={{ visibility: data.ports.includes(id) ? "visible" : "hidden", top: data.pairedWith ? cardHeight / 2 : undefined }}
        />
      ))}
      {data.facadePorts?.map(({ id, type, side, offset }) => (
        <Handle
          key={id}
          id={id}
          type={type}
          position={side === "top" ? Position.Top : Position.Bottom}
          isConnectable={false}
          style={{ left: offset }}
        />
      ))}
      <div className="node-line">
        <span className="type-icon" style={{ color, background: bg }}>
          <Icon size={17} />
        </span>
        <div>
          <div className="node-caption">
            <small title={data.caption}>{data.caption}</small>
            {data.editing ? <Pencil size={13} className="chevron" /> : interactive && !data.inspectAsset && <ChevronDown size={13} className="chevron" />}
          </div>
          <strong title={interactive ? data.registeredName ?? data.label : undefined}>
            {data.label}
          </strong>
        </div>
      </div>
      {data.active && <div className="node-detail">{data.detail}</div>}
    </div>
    {data.inspectAsset && (
      <button type="button" className="asset-info-action graph-asset-info nodrag nopan"
        aria-label={`查看 ${data.registeredName} 的资产详情`} title="资产详情"
        onClick={(event) => {
          event.stopPropagation();
          data.inspectAsset?.(id.slice("asset:".length));
        }}>
        <Info size={15} aria-hidden="true" />
      </button>
    )}
    {data.cardKey && <span className="graph-translation-lock"><CardLock name={data.cardKey} /></span>}
  </>);
}
function Junction() {
  return (
    <>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </>
  );
}
function HangingLabel({ data }: NodeProps<HangingNode>) {
  return (
    <div className="workflow-hanging">
      {data.mounts.map(({ hook, target }, i) => (
        <div
          className="workflow-mount"
          key={i}
          title={`Middleware ${hook} 挂载于 ${target}`}
        >
          <Shield size={14} aria-hidden="true" />
          <strong>{hook}</strong>
          <small>挂载于 {target.split(".").at(-1)}</small>
        </div>
      ))}
    </div>
  );
}
const nodeTypes = {
  effect: GraphCard,
  entry: GraphCard,
  junction: Junction,
  hanging: HangingLabel,
};
function scopeBrace(
  x: number,
  y: number,
  brace: NonNullable<GraphLink["brace"]>,
) {
  const vertical = "top" in brace;
  const [start, end] = vertical
    ? [brace.top, brace.bottom]
    : [brace.left, brace.right];
  const mid = (start + end) / 2;
  const r = scopeBraceDepth / 2;
  const point = (along: number, depth: number) =>
    vertical ? `${x + depth} ${along}` : `${along} ${y + depth}`;
  return [
    `M ${point(start, 2 * r)} Q ${point(start, r)} ${point(start + r, r)}`,
    `L ${point(mid - r, r)} Q ${point(mid, r)} ${point(mid, 0)}`,
    `Q ${point(mid, r)} ${point(mid + r, r)} L ${point(end - r, r)}`,
    `Q ${point(end, r)} ${point(end, 2 * r)}`,
  ].join(" ");
}
function WorkflowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  style,
  markerEnd,
}: EdgeProps<Edge<GraphLink>>) {
  const [focused, setFocused] = useState(false);
  if (!data?.relation) return null;
  const start = `M ${sourceX} ${sourceY}`;
  let path = `${start} L ${targetX} ${targetY}`;
  if (data.type === "fork") path = `${start} H ${targetX} V ${targetY}`;
  const brace = data.brace;
  const titleTop = brace && "titleTop" in brace ? brace.titleTop : undefined;
  if (titleTop !== undefined)
    path = `M ${sourceX} ${titleTop + scopeTitleHeight + 4} V ${targetY}`;
  return (
    <Tooltip
      title={workflowKindLabels[data.relation]}
      placement="top"
      followCursor={!focused}
      disableInteractive
    >
      <g
        tabIndex={0}
        role="img"
        aria-label={workflowKindLabels[data.relation]}
        className="workflow-wire"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {titleTop !== undefined && (
          <BaseEdge
            path={`${start} V ${titleTop - 4}`}
            style={style}
            interactionWidth={18}
          />
        )}
        <BaseEdge
          id={id}
          path={path}
          style={style}
          markerEnd={markerEnd}
          interactionWidth={18}
        />
        {brace && (
          <BaseEdge
            id={id + "-brace"}
            path={scopeBrace(targetX, targetY, brace)}
            style={style}
            interactionWidth={18}
          />
        )}
      </g>
    </Tooltip>
  );
}
function FacadeEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
  markerEnd,
  label,
  labelStyle,
  labelBgStyle,
  data,
}: EdgeProps<Edge<GraphLink>>) {
  if (!data?.route) return null;
  const { startY, endY, gutter, labelX, labelY } = data.route;
  const turns = gutter === undefined ? "" : ` H ${gutter} V ${endY}`;
  return (
    <BaseEdge
      id={id}
      style={style}
      markerEnd={markerEnd}
      path={`M ${sourceX} ${sourceY} V ${startY}${turns} H ${targetX} V ${targetY}`}
      label={label}
      labelStyle={labelStyle}
      labelBgStyle={labelBgStyle}
      labelX={labelX}
      labelY={labelY}
    />
  );
}
function BindingEdge({ id, sourceX, sourceY, targetX, targetY, markerEnd, style }: EdgeProps) {
  return <BaseEdge id={id} path={`M ${sourceX} ${sourceY} L ${targetX} ${targetY}`}
    markerEnd={markerEnd} style={style} />;
}
const edgeTypes = { workflow: WorkflowEdge, facade: FacadeEdge, binding: BindingEdge };
const assetLines = {
  onPublish: { color: "#176e5b", dash: undefined },
  onChange: { color: "#80508a", dash: "8 3 2 3" },
  delivered: { color: "#516775", dash: "2 4" },
  history: { color: "#345d91", dash: "6 3" },
  latest: { color: "#516775", dash: "2 4" },
  await: { color: "#516775", dash: "6 3" },
  collect: { color: "#7b5b27", dash: "8 3" },
};
const initialFitRatio = 0.87;
const initialFit = {
  padding: `${(1 - initialFitRatio) * 50}%`,
  maxZoom: 1.1 * initialFitRatio,
} as const;

function LocateAssetPaths({ count, links }: { count: number; links: GraphLink[] }) {
  const { fitView } = useReactFlow();
  function locate() {
    const nodes = new Set<string>();
    for (const link of links) {
      if (link.production || link.shared || link.lateral) {
        nodes.add(link.from);
        nodes.add(link.to);
      }
    }
    if (nodes.size) void fitView({ ...initialFit, nodes: [...nodes].map((id) => ({ id })) });
  }
  return (
    <Panel position="top-left">
      <button type="button" className="locate-asset-paths" onClick={locate}>定位所选资产路径（{count}）</button>
    </Panel>
  );
}

export function Graph({
  view,
  selected,
  selectLinks,
  onSelect,
  onEdit,
  onInspectAsset,
  search,
  fitThroughFirstAssetRow = false,
  selectedAssetCount = 0,
}: {
  view: GraphView;
  selected: string | null;
  selectLinks: boolean;
  onSelect: (id: string) => void;
  onEdit?: (id: string, anchor: Element) => void;
  onInspectAsset?: (contract: string) => void;
  search: string;
  fitThroughFirstAssetRow?: boolean;
  selectedAssetCount?: number;
}) {
  const nameFor = useEffectName();
  const [openingFit] = useState(() => {
    if (!fitThroughFirstAssetRow) return initialFit;
    const firstRow = Math.min(...view.items.filter(item => item.kind === "Asset").map(item => item.y));
    return { ...initialFit, nodes: view.items.filter(item => item.y <= firstRow).map(({ id }) => ({ id })) };
  });
  const { nodes, edges } = useMemo(() => {
    const ports = new Map(
      view.items.map((item) => [item.id, new Set<string>()]),
    );
    if (view.main) ports.set("main", new Set());
    const facadePorts = new Map(
      view.items.map((item) => [
        item.id,
        [] as NonNullable<CardData["facadePorts"]>,
      ]),
    );
    const byId = new Map(view.items.map((item) => [item.id, item]));
    const edges: Edge[] = view.links.map((link) => {
      const { from, to, shared, production, inChain, type, relation, route } =
        link;
      const reverse =
        link.lateral && (byId.get(from)?.x ?? 0) > (byId.get(to)?.x ?? 0);
      const sourceItem = byId.get(from), targetItem = byId.get(to);
      const connector = sourceItem?.kind === "Context" && sourceItem.pairedWith === to;
      const sourceHandle = !connector && sourceItem?.pairedWith && (sourceItem.kind === "Asset") === !!reverse
        ? "source" : reverse ? "source-left" : "right";
      const targetHandle = !connector && targetItem?.pairedWith && (targetItem.kind === "Context") === !!reverse
        ? "target" : reverse ? "target-right" : "left";
      if (route) {
        facadePorts.get(from)!.push({ ...route.source, type: "source" });
        facadePorts.get(to)!.push({ ...route.target, type: "target" });
      } else {
        ports.get(from)?.add(link.lateral ? sourceHandle : "source");
        ports.get(to)?.add(link.lateral ? targetHandle : "target");
      }
      const active = from === selected || to === selected;
      const label = link.anchor
        ? ["anchor", ...(link.anchor.for ?? []).map(name => nameFor("asset:" + name)),
            link.anchor.through && nameFor(link.anchor.through)].filter(Boolean).join(" · ")
        : link.label;
      const assetLine = link.assetMode && assetLines[link.assetMode];
      const color = assetLine ? assetLine.color : inChain && !production
        ? "#386f9b"
        : shared || production
          ? "#08735b"
          : active
            ? "#168c79"
            : "#85979f";
      return {
        id:
          route?.source.id ??
          JSON.stringify([
            from,
            to,
            link.request,
            link.access,
            link.label,
          ]),
        source: from,
        target: to,
        ...(link.lateral && { sourceHandle: sourceHandle === "source" ? undefined : sourceHandle,
          targetHandle: targetHandle === "target" ? undefined : targetHandle }),
        ...(route && {
          sourceHandle: route.source.id,
          targetHandle: route.target.id,
        }),
        type: connector ? "binding" : route ? "facade" : relation ? "workflow" : (type ?? "smoothstep"),
        ...((link.request || link.label) && {
          label: label ?? link.request,
          ariaLabel: `${from} → ${to} · ${label ?? link.request}`,
          labelStyle: {
            fill: route && !active && !production ? "#4b616c" : color,
            fontSize: 11,
          },
          labelBgStyle: { fill: "#f8fbfa" },
        }),
        ...(!selectLinks && {
          selectable: false,
          focusable: false,
          ariaRole: "presentation" as const,
        }),
        data: relation || route ? link : undefined,
        pathOptions: { borderRadius: 5, offset: 12, stepPosition: 0 },
        style: {
          stroke: color,
          strokeWidth: 1.5,
          opacity: link.muted ? 0.22 : 1,
          strokeDasharray: assetLine ? assetLine.dash :
            link.access === "streams"
              ? "2 4"
              : link.access === "requires"
                ? "3 5"
                : link.request ||
                    ["requests", "anchor", "select"].includes(link.access ?? "")
                  ? "7 3"
                  : undefined,
          cursor: selectLinks || onEdit ? "pointer" : undefined,
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });
    const needle = search.trim().toLowerCase();
    const nodes: CanvasNode[] = view.items.map((item): CardNode => {
      const label = nodeLabel(item, nameFor);
      const peer = item.pairedWith ? byId.get(item.pairedWith) : undefined;
      const active = item.id === selected && item.assetSelected === undefined;
      const height = active ? expandedCardHeight : cardHeight;
      const routedPorts = facadePorts.get(item.id)!;
      return {
        id: item.id,
        type: "effect",
        position: { x: item.x, y: item.y },
        width: cardWidth,
        height,
        ...(routedPorts.length > 0 && {
          handles: [...routedPorts.map(({ id, type, side, offset }) => ({
            id,
            type,
            position: side === "top" ? Position.Top : Position.Bottom,
            x: offset - 3,
            y: (side === "top" ? 0 : height) - 3,
            width: 6,
            height: 6,
          })), ...(peer ? [{
            id: item.kind === "Asset" ? "left" : "right",
            type: item.kind === "Asset" ? "target" as const : "source" as const,
            position: item.kind === "Asset" ? Position.Left : Position.Right,
            x: (item.kind === "Asset" ? 0 : cardWidth) - 3, y: cardHeight / 2 - 3,
            width: 6, height: 6,
          }] : [])],
        }),
        ariaLabel: label,
        data: {
          ...item,
          label,
          registeredName: item.label,
          inspectAsset: item.kind === "Asset" ? onInspectAsset : undefined,
          cardKey: item.id.startsWith("asset:") ? item.id : item.label,
          editing: !!onEdit,
          active,
          ports: [...ports.get(item.id)!],
          facadePorts: routedPorts,
          dim:
            item.muted ||
            (!!needle && ![item.label, label, ...(peer ? [peer.label, nodeLabel(peer, nameFor)] : [])]
              .some(n => n.toLowerCase().includes(needle))),
        },
      };
    });
    if (view.main) {
      nodes.push({
        id: "main",
        type: "entry",
        data: {
          label: "main",
          kind: "Node",
          caption: onEdit ? "编辑根分支" : "程序入口",
          editing: !!onEdit,
          ports: [...ports.get("main")!],
        },
        position: view.main,
        origin: [0.5, 1],
        width: cardWidth,
        height: cardHeight,
        ariaLabel: "main · 程序入口",
        selectable: false,
        focusable: false,
      });
    }
    for (const { id, x, y, height, mounts } of view.hanging ?? []) {
      nodes.push({
        id,
        type: "hanging",
        position: { x, y },
        width: hangingWidth,
        height,
        data: { mounts: mounts.map(m => ({ ...m, hook: nameFor(m.hook) })) },
        selectable: false,
        focusable: false,
        ariaLabel: mounts
          .map(({ hook, target }) => `${nameFor(hook)} 挂载于 ${target}`)
          .join("；"),
      });
    }
    for (const join of view.junctions ?? []) {
      nodes.push({
        id: join.id,
        type: "junction",
        position: { x: join.x - 1, y: join.y - 1 },
        width: 2,
        height: 2,
        selectable: false,
        focusable: false,
        ariaRole: "presentation",
        domAttributes: { "aria-hidden": true },
        style: { pointerEvents: "none", opacity: 0 },
        data: {},
      });
    }
    return { nodes, edges };
  }, [view, selected, selectLinks, search, onEdit, onInspectAsset, nameFor]);
  return (
    <ReactFlow<CanvasNode>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={openingFit}
      minZoom={0.12}
      maxZoom={2.5}
      nodesDraggable={false}
      nodesConnectable={false}
      deleteKeyCode={null}
      nodesFocusable={false}
      onNodeClick={(event, n) => {
        if (onEdit && (n.type === "effect" || n.type === "entry"))
          onEdit(n.id, event.currentTarget as Element);
        else if (n.type === "effect") onSelect(n.id);
      }}
      onEdgeClick={onEdit
        ? (event, edge) => onEdit(String(edge.data?.branchId ?? "main"), event.currentTarget as Element)
        : selectLinks ? (_, edge) => onSelect(edge.target) : undefined}
      onPaneClick={() => onSelect("")}
    >
      <Background color="#cbd3d9" gap={17} size={1} />
      {selectedAssetCount > 0 && <LocateAssetPaths count={selectedAssetCount} links={view.links} />}
      <ViewportPortal>
        {view.scopeLabels?.map(({ id, x, y }) => (
          <span
            key={id}
            className="workflow-scope-label"
            style={{ left: x, top: y }}
          >
            {workflowKindLabels.Lifelong}
          </span>
        ))}
      </ViewportPortal>
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
