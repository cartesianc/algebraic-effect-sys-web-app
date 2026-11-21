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
  request?: string;
  from: string;
  to: string;
  brace?:
    | { top: number; bottom: number }
    | { left: number; right: number; titleTop: number };
  type?: "straight" | "fork" | "detour";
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
  const contexts = new Map<string, Effect>();
  for (const effect of effects.values()) {
    if (effect.typing.asset) contexts.set(effect.typing.asset.contract, effect);
  }

  // Keep request and Input edges distinct. Reader declarations never launch a producer.
  const predecessors = new Map<
    string,
    { effect: Effect; request?: string }[]
  >();
  const requesters = new Map<string, string[]>(),
    readers = new Map<string, string[]>();
  for (const effect of effects.values()) {
    const before: { effect: Effect; request?: string }[] = [];
    for (const { access, contract } of effect.demands) {
      const uses = access === "requests" ? requesters : readers;
      const names = uses.get(contract) ?? [];
      if (!names.includes(effect.name)) names.push(effect.name);
      uses.set(contract, names);
      const context = contexts.get(contract);
      if (access === "requests" && context)
        before.push({ effect: context, request: contract });
    }
    const input = effects.get(effect.input);
    if (input) before.push({ effect: input });
    predecessors.set(effect.name, before);
  }
  function script(terminal: string) {
    const seen = new Set<string>(),
      ordered: Effect[] = [];
    function visit(effect: Effect) {
      if (seen.has(effect.name)) return;
      seen.add(effect.name);
      for (const p of predecessors.get(effect.name) ?? []) visit(p.effect);
      ordered.push(effect);
    }
    const last = effects.get(terminal);
    if (last) visit(last);
    return ordered;
  }
  const terminals = new Set<string>(),
    deciding = new Set<string>();
  for (const node of flatten(snapshot.workflow)) {
    if (node.effect) terminals.add(node.effect);
    if (!node.selector) continue;
    terminals.add(node.selector);
    // SDK candidateCases includes inherited requires. Only the Context attached
    // to this selector (possibly via Pure) provides the deciding asset.
    for (const candidate of node.children) {
      for (
        let e = effects.get(candidate.effect ?? "");
        e;
        e = effects.get(e.input)
      ) {
        for (const demand of e.demands) {
          const context = contexts.get(demand.contract);
          if (demand.access !== "requires" || !context || context.typing.stream)
            continue;
          let anchor = effects.get(context.input);
          while (anchor?.typing.kind === "Pure")
            anchor = effects.get(anchor.input);
          if (anchor?.name === node.selector) deciding.add(demand.contract);
        }
      }
    }
  }
  const chains = new Map<string, Effect[]>();
  const owners = new Map<string, string[]>();
  for (const terminal of terminals) {
    const path = script(terminal);
    chains.set(terminal, path);
    for (const e of path) {
      const users = owners.get(e.name) ?? [];
      users.push(terminal);
      owners.set(e.name, users);
    }
  }
  const consumers = new Set(owners.keys()),
    requestedSteps = new Set<string>();
  const assets = [...contexts].map(([contract, context]) => {
    const chain = script(context.name);
    const requesting = requesters.get(contract) ?? [],
      reading = readers.get(contract) ?? [];
    if (requesting.some((name) => consumers.has(name))) {
      for (const e of chain) requestedSteps.add(e.name);
    }
    const continuous = !!context.typing.stream;
    const unrequested =
      !continuous && !deciding.has(contract) && !requesting.length;
    return {
      ...context.typing.asset!,
      id: assetId(contract),
      chain,
      requesting,
      reading,
      continuous,
      readable: context.typing.require === true,
      deciding: deciding.has(contract),
      unrequested,
    };
  });
  const handlers = new Map<string, Set<string>>();
  for (const b of snapshot.bindings) {
    if (!handlers.has(b.effect)) handlers.set(b.effect, new Set());
    handlers.get(b.effect)!.add(b.handler);
  }
  return {
    effects,
    consumers,
    chains,
    assets,
    handlers,
    predecessors,
    owners,
    requestedSteps,
    script,
  };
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
  const owners = index.owners.get(name)!;
  if (owners.length === 1)
    return { path: index.chains.get(owners[0])!, choices: [] };
  return { path: index.script(name), choices: owners };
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
  const producing = new Set(producer.map((e) => e.name));
  const consuming = new Set(selected.map((e) => e.name));
  const visible = new Set([...index.consumers, ...producing]);
  const items: GraphItem[] = [],
    links: GraphLink[] = [];
  // Each Input or request starts in an earlier row. A shared producer occupies one card.
  const rows = new Map<string, number>(),
    widths: number[] = [];
  function row(name: string): number {
    const cached = rows.get(name);
    if (cached !== undefined) return cached;
    rows.set(name, 0);
    let depth = 0;
    for (const { effect } of index.predecessors.get(name) ?? []) {
      if (visible.has(effect.name))
        depth = Math.max(depth, row(effect.name) + 1);
    }
    rows.set(name, depth);
    return depth;
  }
  for (const name of visible) {
    const effect = index.effects.get(name)!;
    const depth = row(name),
      lane = widths[depth] ?? 0;
    widths[depth] = lane + 1;
    const shared = (index.owners.get(name)?.length ?? 0) > 1;
    const caption = [
      index.requestedSteps.has(name) && "requests 前驱",
      shared && "共用",
      effect.typing.kind,
    ]
      .filter(Boolean)
      .join(" · ");
    items.push({
      id: name,
      label: name,
      kind: effect.typing.kind,
      caption,
      detail:
        [...(index.handlers.get(name) ?? [])].join(" · ") || "无 Handler 绑定",
      x: lane * columnGap,
      y: depth * rowGap,
      shared,
      production: producing.has(name),
      inChain: consuming.has(name),
    });
    for (const p of index.predecessors.get(name) ?? []) {
      const from = p.effect.name;
      if (!visible.has(from)) continue;
      links.push({
        from,
        to: name,
        type: depth - row(from) > 1 ? "detour" : undefined,
        request: p.request,
        production: producing.has(from) && producing.has(name),
        inChain: consuming.has(from) && consuming.has(name),
      });
    }
  }
  return { items, links };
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
