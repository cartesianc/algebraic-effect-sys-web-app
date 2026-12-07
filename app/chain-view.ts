import { type AssetRelation, type Workflow } from "./console-model";

export const cardWidth = 180;
export const contextAssetOffset = cardWidth + 72;
export const cardHeight = 72;
export const expandedCardHeight = cardHeight + 25;
export const scopeBraceDepth = 11;
export const scopeTitleHeight = 18;
export const hangingWidth = 172;
const hangingGap = 14;
const hangingRowHeight = 52;

export type GraphItem = {
  muted?: boolean;
  id: string;
  label: string;
  kind: string;
  caption: string;
  detail: string;
  x: number;
  y: number;
  shared?: boolean;
  production?: boolean;
  inChain?: boolean;
  assetSelected?: boolean;
  pairedWith?: string;
};
export type FacadePort = {
  id: string;
  side: "top" | "bottom";
  offset: number;
};
export type GraphLink = {
  anchor?: { for?: string[]; through?: string };
  label?: string;
  access?: string;
  muted?: boolean;
  lateral?: boolean;
  request?: string;
  assetMode?: AssetRelation["mode"];
  from: string;
  to: string;
  brace?:
    | { top: number; bottom: number }
    | { left: number; right: number; titleTop: number };
  type?: "straight" | "fork";
  route?: {
    source: FacadePort;
    target: FacadePort;
    startY: number;
    endY: number;
    gutter?: number;
    labelX: number;
    labelY: number;
  };
  relation?: Exclude<Workflow["kind"], "Node">;
  branchId?: string;
  shared?: boolean;
  production?: boolean;
  inChain?: boolean;
};
export type GraphView = {
  items: GraphItem[];
  links: GraphLink[];
  main?: { x: number; y: number };
  scopeLabels?: { id: string; x: number; y: number }[];
  hanging?: {
    id: string;
    x: number;
    y: number;
    height: number;
    mounts: NonNullable<Workflow["hanging"]>;
  }[];
  junctions?: { id: string; x: number; y: number }[];
};

export function assetId(contract: string) {
  return "asset:" + contract;
}

export function workflowView(
  root: Workflow,
  selected: string | null = null,
  preserveBranches = false,
): GraphView {
  const items: GraphItem[] = [],
    links: GraphLink[] = [];
  const junctions: NonNullable<GraphView["junctions"]> = [];
  const scopeLabels: NonNullable<GraphView["scopeLabels"]> = [];
  const hanging: NonNullable<GraphView["hanging"]> = [];
  const gap = 40;
  const scopePadding = 16;
  const scopeBraceTopInset = 13; // 4px below the centre of the 18px title line.
  // Horizontal run from the centre of a two-card Parallel fork to one child.
  const scopeRight = (cardWidth + gap) / 2;
  const scopeDown = gap + scopePadding;
  // Each subtree has a vertical axis through its entry and exit. Coordinates
  // are relative to its entry.
  type Layout = {
    branch: Workflow;
    scopeBelow: boolean;
    children: Layout[];
    x: number;
    y: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  function measure(branch: Workflow, parent?: Workflow["kind"]): Layout | null {
    const scope = branch.kind === "Lifelong";
    const box: Layout = {
      branch,
      scopeBelow: scope && parent === "Parallel",
      children: [],
      x: 0,
      y: 0,
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    };
    if (branch.kind === "Node") {
      return {
        ...box,
        left: -cardWidth / 2,
        right: cardWidth / 2,
        top: -cardHeight / 2,
        bottom: expandedCardHeight - cardHeight / 2,
      };
    }
    for (const child of branch.children) {
      const layout = measure(child, branch.kind);
      if (!layout) continue;
      if (
        branch.kind === "Chain" &&
        child.kind === "Chain" &&
        !preserveBranches &&
        !child.hanging?.length
      ) {
        // A nested sequence continues on the same wire. Keep the leaves' original paths.
        for (const step of layout.children) box.children.push(step);
      } else {
        box.children.push(layout);
      }
    }
    const children = box.children;
    if (!children.length) return null;
    const across = branch.kind === "Parallel" || branch.kind === "Alternative";
    let cursor = 0,
      minTop = 0;
    for (const child of children) {
      minTop = Math.min(minTop, child.top);
      if (across || scope) {
        child.x = cursor - child.left;
        if (scope) child.y = -child.top;
        cursor = child.x + outerRight(child) + gap;
      } else {
        child.y = cursor - child.top;
        cursor = child.y + outerBottom(child) + gap;
      }
    }
    let dx = 0,
      dy = -children[0].y;
    if (across) {
      dx = -(children[0].x + children[children.length - 1].x) / 2;
      dy = gap - minTop;
    } else if (scope) {
      dx = box.scopeBelow
        ? -(cursor - gap) / 2
        : scopeRight + scopeBraceDepth + scopePadding;
      dy = box.scopeBelow ? scopeDown + scopeBraceDepth + scopePadding : 0;
    } else if (children.length === 1) {
      // Even a unary Chain has a short, identifiable incoming segment.
      dy = gap;
    }
    for (const child of children) {
      child.x += dx;
      child.y += dy;
      box.left = Math.min(box.left, child.x + child.left);
      box.right = Math.max(box.right, child.x + outerRight(child));
      box.top = Math.min(box.top, child.y + child.top);
      box.bottom = Math.max(box.bottom, child.y + outerBottom(child));
    }
    if (scope) {
      if (!box.scopeBelow) box.top -= scopeBraceTopInset + scopePadding;
      box.bottom += scopePadding;
    }
    return box;
  }
  // Reserve the annotation beside its own subtree before laying out siblings.
  function outerRight(box: Layout) {
    return (
      box.right + (box.branch.hanging?.length ? hangingGap + hangingWidth : 0)
    );
  }
  function outerBottom(box: Layout) {
    return Math.max(
      box.bottom,
      box.top + (box.branch.hanging?.length ?? 0) * hangingRowHeight,
    );
  }
  function place(
    layout: Layout,
    x: number,
    y: number,
    continues: boolean,
  ): { entry: string; exit: string; bottom: number } {
    const ends = placeBody(layout, x, y, continues);
    const mounts = layout.branch.hanging;
    if (mounts?.length) {
      const top = y + layout.top;
      const height = Math.max(
        ends.bottom - top,
        mounts.length * hangingRowHeight,
      );
      hanging.push({
        id: "hanging:" + JSON.stringify(layout.branch.path),
        x: x + layout.right + hangingGap,
        y: top,
        height,
        mounts,
      });
      ends.bottom = top + height;
    }
    return ends;
  }
  function placeBody(layout: Layout, x: number, y: number, continues: boolean) {
    const { branch, children } = layout;
    const id = JSON.stringify(branch.path);
    const relation = branch.kind;
    if (relation === "Node") {
      const top = y - cardHeight / 2;
      items.push({
        id,
        label: branch.effect!,
        kind: relation,
        caption: "AST  [" + branch.path.join(", ") + "]",
        detail: branch.effect!,
        x: x - cardWidth / 2,
        y: top,
      });
      return {
        entry: id,
        exit: id,
        bottom: top + (id === selected ? expandedCardHeight : cardHeight),
      };
    }
    const across = relation === "Parallel" || relation === "Alternative";
    const continuation =
      across && continues && children.length > 1 ? "join:" + id : undefined;
    let entry = id,
      exit = id,
      junctionY = y,
      bottom = y;
    for (const [i, child] of children.entries()) {
      const next = across
        ? continues && children.length === 1
        : relation === "Chain" && (continues || i < children.length - 1);
      const ends = place(child, x + child.x, y + child.y, next);
      bottom = Math.max(bottom, ends.bottom);
      if (relation === "Chain") {
        if (i === 0 && children.length > 1) entry = ends.entry;
        else
          links.push({
            from: exit,
            to: ends.entry,
            relation,
            branchId: id,
            type: "straight",
          });
        exit = ends.exit;
      } else if (across) {
        links.push({ from: id, to: ends.entry, relation, branchId: id, type: "fork" });
        if (children.length === 1) exit = ends.exit;
      }
    }
    if (relation === "Lifelong") {
      const scope = "scope:" + id;
      bottom += scopePadding;
      if (layout.scopeBelow) {
        const tipY = y + scopeDown;
        const titleTop = tipY - scopePadding - scopeTitleHeight;
        scopeLabels.push({ id, x, y: titleTop });
        junctions.push({ id: scope, x, y: tipY });
        links.push({
          from: id,
          to: scope,
          relation,
          branchId: id,
          brace: {
            left: x + layout.left,
            right: x + layout.right,
            titleTop,
          },
        });
      } else {
        const titleTop = y + layout.top;
        const top = titleTop + scopeBraceTopInset;
        const left = scopeRight + scopeBraceDepth + scopePadding;
        scopeLabels.push({ id, x: x + (left + layout.right) / 2, y: titleTop });
        junctionY = (top + bottom) / 2;
        junctions.push({ id: scope, x: x + scopeRight, y: junctionY });
        links.push({ from: id, to: scope, relation, branchId: id, brace: { top, bottom } });
      }
    }
    if (relation !== "Chain" || children.length === 1)
      junctions.push({ id, x, y: junctionY });
    // Keep layout space for expansion, but start the arrow at the visible cards' bottom edge.
    if (continuation) junctions.push({ id: continuation, x, y: bottom });
    return { entry, exit: continuation ?? exit, bottom };
  }
  const layout = measure(root);
  const main = { x: 0, y: (layout?.top ?? 0) - gap };
  if (layout) {
    const { entry } = place(layout, 0, 0, false);
    links.unshift({
      from: "main",
      to: entry,
      type: "straight",
    });
  }
  return { items, links, junctions, main, scopeLabels, hanging };
}
