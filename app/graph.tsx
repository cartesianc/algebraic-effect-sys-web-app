"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Tooltip } from "@mui/material";
import {
  ReactFlow,
  Background,
  BaseEdge,
  Controls,
  Handle,
  MarkerType,
  Position,
  type Node,
  type NodeProps,
  type Edge,
  type EdgeProps,
  type ReactFlowInstance,
  type Viewport,
} from "@xyflow/react";
import { ChevronDown } from "lucide-react";
import { styleOf, type Effect } from "./console-model";
import {
  cardHeight,
  cardWidth,
  expandedCardHeight,
  scopeBraceWidth,
  type GraphLink,
  type GraphView,
} from "./chain-view";

type CardData = {
  label: string;
  kind: string;
  caption: string;
  active?: boolean;
  dim?: boolean;
  shared?: boolean;
  production?: boolean;
  inChain?: boolean;
  ports: string[];
  detail?: string;
};
type CardNode = Node<CardData, "effect" | "entry">;
type CanvasNode = CardNode | Node<Record<string, never>, "junction">;
function GraphCard({ data, type }: NodeProps<CardNode>) {
  const interactive = type === "effect";
  const [Icon, color, bg] = styleOf(data.kind);
  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? data.label : undefined}
      aria-expanded={interactive ? data.active : undefined}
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
      <div className="node-line">
        <span className="type-icon" style={{ color, background: bg }}>
          <Icon size={17} />
        </span>
        <div>
          <small>{data.caption}</small>
          <strong title={interactive ? data.label : undefined}>
            {data.label}
          </strong>
        </div>
        {interactive && <ChevronDown size={13} className="chevron" />}
      </div>
      {data.active && <div className="node-detail">{data.detail}</div>}
    </div>
  );
}
function Junction() {
  return (
    <>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </>
  );
}
const nodeTypes = { effect: GraphCard, entry: GraphCard, junction: Junction };
function scopeBrace(right: number, top: number, bottom: number) {
  const midY = (top + bottom) / 2;
  const r = scopeBraceWidth / 2;
  return [
    `M ${right} ${top} q ${-r} 0 ${-r} ${r}`,
    `V ${midY - r} q 0 ${r} ${-r} ${r}`,
    `q ${r} 0 ${r} ${r} V ${bottom - r}`,
    `q 0 ${r} ${r} ${r}`,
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
  if (data.scopeTop !== undefined)
    path = `${start} H ${targetX - scopeBraceWidth}`;
  return (
    <Tooltip
      title={data.relation}
      placement="top"
      followCursor={!focused}
      disableInteractive
    >
      <g
        tabIndex={0}
        role="img"
        aria-label={data.relation}
        className="workflow-wire"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        <BaseEdge
          id={id}
          path={path}
          style={style}
          markerEnd={markerEnd}
          interactionWidth={18}
        />
        {data.scopeTop !== undefined && (
          <BaseEdge
            id={id + "-brace"}
            path={scopeBrace(targetX, data.scopeTop, targetY)}
            style={style}
            interactionWidth={18}
          />
        )}
      </g>
    </Tooltip>
  );
}
const edgeTypes = { workflow: WorkflowEdge };

export function Graph({
  view,
  producer,
  selected,
  selectLinks,
  onSelect,
  search,
}: {
  view: GraphView;
  producer: Effect[];
  selected: string | null;
  selectLinks: boolean;
  onSelect: (id: string) => void;
  search: string;
}) {
  const flow = useRef<ReactFlowInstance<CanvasNode, Edge> | null>(null);
  const overview = useRef<Viewport | null>(null);
  useEffect(() => {
    const map = flow.current;
    if (!map) return;
    if (producer.length) {
      overview.current ??= map.getViewport();
      const frame = requestAnimationFrame(() => {
        void map.fitView({
          nodes: producer.map((e) => ({ id: e.name })),
          padding: 0.22,
          maxZoom: 1.1,
        });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (overview.current) void map.setViewport(overview.current);
    overview.current = null;
  }, [producer]);
  const { nodes, edges } = useMemo(() => {
    const ports = new Map(
      view.items.map((item) => [item.id, new Set<string>()]),
    );
    for (const entry of view.entries ?? []) ports.set(entry.id, new Set());
    const edges: Edge[] = view.links.map((link) => {
      const { from, to, shared, production, inChain, type, relation } = link;
      ports.get(from)?.add("source");
      ports.get(to)?.add("target");
      const active = from === selected || to === selected;
      const color =
        shared || production
          ? "#08735b"
          : inChain
            ? "#386f9b"
            : active
              ? "#168c79"
              : "#85979f";
      return {
        id: JSON.stringify([from, to]),
        source: from,
        target: to,
        type: relation ? "workflow" : (type ?? "smoothstep"),
        ...(!selectLinks && {
          selectable: false,
          focusable: false,
          ariaRole: "presentation" as const,
        }),
        data: relation ? link : undefined,
        pathOptions: { borderRadius: 5, offset: 12, stepPosition: 0 },
        style: {
          stroke: color,
          strokeWidth: shared || production || inChain ? 3 : active ? 2.5 : 1.5,
          strokeDasharray: production ? "6 3" : undefined,
          cursor: selectLinks ? "pointer" : undefined,
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });
    const needle = search.trim().toLowerCase();
    const nodes: CanvasNode[] = view.items.map((item) => {
      const active = item.id === selected;
      return {
        id: item.id,
        type: "effect",
        position: { x: item.x, y: item.y },
        width: cardWidth,
        height: active ? expandedCardHeight : cardHeight,
        ariaLabel: item.label,
        data: {
          ...item,
          active,
          ports: [...ports.get(item.id)!],
          dim: !!needle && !item.label.toLowerCase().includes(needle),
        },
      };
    });
    for (const entry of view.entries ?? []) {
      const caption = entry.label === "main" ? "程序入口" : "作用域入口";
      nodes.push({
        id: entry.id,
        type: "entry",
        data: {
          label: entry.label,
          kind: "Node",
          caption,
          ports: [...ports.get(entry.id)!],
        },
        position: { x: entry.x, y: entry.y },
        origin: [0.5, 1],
        width: cardWidth,
        height: cardHeight,
        ariaLabel: entry.label + " · " + caption,
        selectable: false,
        focusable: false,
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
  }, [view, selected, selectLinks, search]);
  return (
    <ReactFlow<CanvasNode>
      onInit={(instance) => {
        flow.current = instance;
      }}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: 0.08, maxZoom: 1.1 }}
      minZoom={0.12}
      maxZoom={2.5}
      nodesDraggable={false}
      nodesConnectable={false}
      deleteKeyCode={null}
      nodesFocusable={false}
      onNodeClick={(_, n) => {
        if (n.type === "effect") onSelect(n.id);
      }}
      onEdgeClick={selectLinks ? (_, edge) => onSelect(edge.target) : undefined}
      onPaneClick={() => onSelect("")}
    >
      <Background color="#cbd3d9" gap={17} size={1} />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
