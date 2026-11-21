import {
  flatten,
  type Effect,
  type Snapshot,
  type Workflow,
} from "./console-model";

export const cardWidth = 180;
export const cardHeight = 60;
export const expandedCardHeight = 85;
export const scopeBraceDepth = 11;
export const scopeTitleHeight = 18;
const rowGap = 108;
const columnGap = 255;

export type GraphItem = {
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
};
export type GraphLink = {
  from: string;
  to: string;
  brace?:
    | { top: number; bottom: number }
    | { left: number; right: number; titleTop: number };
  type?: "straight" | "fork";
  relation?: Exclude<Workflow["kind"], "Node">;
  shared?: boolean;
  production?: boolean;
  inChain?: boolean;
};
export type GraphView = {
  items: GraphItem[];
  links: GraphLink[];
  main?: { x: number; y: number };
  scopeLabels?: { id: string; x: number; y: number }[];
  junctions?: { id: string; x: number; y: number }[];
};

export function assetId(contract: string) {
  return "asset:" + contract;
}

export function chainIndex(snapshot: Snapshot) {
  const effects = new Map(
    snapshot.registrations.map(({ effect }) => [effect.name, effect]),
  );
  // Input is single-valued and acyclic in a published SDK snapshot.
  function inputChain(terminal: string) {
    const chain: Effect[] = [];
    for (let e = effects.get(terminal); e; e = effects.get(e.input))
      chain.push(e);
    return chain.reverse();
  }
  const terminals = new Set<string>();
  for (const node of flatten(snapshot.workflow)) {
    if (node.effect) terminals.add(node.effect);
    if (node.selector) terminals.add(node.selector);
  }
  const chains = new Map<string, Effect[]>();
  const consumers = new Set<string>();
  for (const terminal of terminals) {
    const path = inputChain(terminal);
    chains.set(terminal, path);
    for (const e of path) consumers.add(e.name);
  }
  const assets = [...effects.values()].flatMap((e) => {
    const asset = e.typing.asset;
    return asset
      ? [{ ...asset, id: assetId(asset.contract), chain: inputChain(e.name) }]
      : [];
  });
  const handlers = new Map<string, Set<string>>();
  for (const b of snapshot.bindings) {
    if (!handlers.has(b.effect)) handlers.set(b.effect, new Set());
    handlers.get(b.effect)!.add(b.handler);
  }
  return { effects, consumers, chains, assets, handlers };
}
export type ChainIndex = ReturnType<typeof chainIndex>;

export function consumerSelection(
  index: ChainIndex | null,
  name: string | null,
) {
  if (!index || !name || !index.consumers.has(name))
    return { path: [], choices: [] };
  const mounted = index.chains.get(name);
  if (mounted) return { path: mounted, choices: [] };
  const matches = [...index.chains].filter(([, path]) =>
    path.some((e) => e.name === name),
  );
  const path = matches[0][1];
  if (matches.length === 1) return { path, choices: [] };
  // A shared input identifies the prefix. Descendants only belong to a particular terminal.
  return {
    path: path.slice(0, path.findIndex((e) => e.name === name) + 1),
    choices: matches.map(([terminal]) => terminal),
  };
}

export function chainDemands(path: Effect[]) {
  const demands = new Map<string, Set<string>>();
  for (const effect of path) {
    for (const { contract, access } of effect.demands) {
      if (!demands.has(contract)) demands.set(contract, new Set());
      demands.get(contract)!.add(access);
    }
  }
  return demands;
}

export function consoleView(
  index: ChainIndex,
  selected: Effect[],
  producer: Effect[],
): GraphView {
  const { effects, consumers, handlers } = index;
  const producing = new Set(producer.map((e) => e.name));
  const consuming = new Set(selected.map((e) => e.name));
  const items = new Map<string, GraphItem>();
  const links: GraphLink[] = [];
  const children = new Map<string, Effect[]>();
  const roots: Effect[] = [];
  for (const name of consumers) {
    const e = effects.get(name)!;
    if (!consumers.has(e.input)) roots.push(e);
    else {
      if (!children.has(e.input)) children.set(e.input, []);
      children.get(e.input)!.push(e);
    }
  }
  function placeEffect(e: Effect, x: number, y: number) {
    const production = producing.has(e.name);
    const shared = production && consumers.has(e.name);
    items.set(e.name, {
      id: e.name,
      label: e.name,
      kind: e.typing.kind,
      caption:
        (shared ? "共线 · " : production ? "生产 · " : "") + e.typing.kind,
      detail:
        [...(handlers.get(e.name) ?? [])].join(" · ") || "无 Handler 绑定",
      x,
      y,
      shared,
      production,
      inChain: consuming.has(e.name),
    });
  }
  let row = 0;
  function placeTree(e: Effect, lane: number): number {
    placeEffect(e, lane * columnGap, row++ * rowGap);
    let lastLane = lane;
    for (const [i, child] of (children.get(e.name) ?? []).entries()) {
      lastLane = placeTree(child, i === 0 ? lane : lastLane + 1);
      links.push({
        from: e.name,
        to: child.name,
        shared: producing.has(e.name) && producing.has(child.name),
        inChain: consuming.has(e.name) && consuming.has(child.name),
      });
    }
    return lastLane;
  }
  for (const root of roots) placeTree(root, 0);
  // Input has one parent. Once a production path leaves the visible forest,
  // its remaining registrations form one branch ending in the asset's Context.
  const suffix = producer.filter((e) => !items.has(e.name));
  if (suffix.length) {
    const anchor = items.get(suffix[0].input);
    const existing = [...items.values()];
    const y = anchor ? anchor.y + rowGap : 0;
    let x = anchor
      ? anchor.x + columnGap
      : existing.reduce((right, n) => Math.max(right, n.x + columnGap), 0);
    while (
      existing.some(
        (n) => n.x === x && n.y >= y && n.y < y + suffix.length * rowGap,
      )
    )
      x += columnGap;
    suffix.forEach((e, i) => {
      placeEffect(e, x, y + i * rowGap);
      if (items.has(e.input))
        links.push({ from: e.input, to: e.name, production: true });
    });
  }
  return { items: [...items.values()], links };
}

export function workflowView(
  root: Workflow,
  selected: string | null = null,
): GraphView {
  const items: GraphItem[] = [],
    links: GraphLink[] = [];
  const junctions: NonNullable<GraphView["junctions"]> = [];
  const scopeLabels: NonNullable<GraphView["scopeLabels"]> = [];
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
      if (branch.kind === "Chain" && child.kind === "Chain") {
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
        cursor = child.x + child.right + gap;
      } else {
        child.y = cursor - child.top;
        cursor = child.y + child.bottom + gap;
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
      box.right = Math.max(box.right, child.x + child.right);
      box.top = Math.min(box.top, child.y + child.top);
      box.bottom = Math.max(box.bottom, child.y + child.bottom);
    }
    if (scope) {
      if (!box.scopeBelow) box.top -= scopeBraceTopInset + scopePadding;
      box.bottom += scopePadding;
    }
    return box;
  }
  function place(
    layout: Layout,
    x: number,
    y: number,
    continues: boolean,
  ): { entry: string; exit: string; bottom: number } {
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
            type: "straight",
          });
        exit = ends.exit;
      } else if (across) {
        links.push({ from: id, to: ends.entry, relation, type: "fork" });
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
        links.push({ from: id, to: scope, relation, brace: { top, bottom } });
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
  return { items, links, junctions, main, scopeLabels };
}
