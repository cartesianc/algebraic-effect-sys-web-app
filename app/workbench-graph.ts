import {
  declaredHandlers,
  type AssetRelation,
  type ConsumerChain,
  type FacadeAsset,
  type FacadeGraph,
  type Snapshot,
} from "./console-model";
import {
  assetId,
  cardWidth,
  contextAssetOffset,
  type GraphItem,
  type GraphLink,
  type GraphView,
} from "./chain-view";
import { declarationPositions, routeFacade } from "./facade-routes";

function card(
  id: string,
  kind: string,
  x: number,
  y: number,
  detail = "",
): GraphItem {
  return {
    id,
    kind,
    label: id.startsWith("asset:") ? id.slice(6) : id,
    caption: kind,
    x,
    y,
    detail,
  };
}

// Layer only the explicit parent relation. Sibling parents never become successive steps.
function levels(ids: string[], parents: Map<string, string[]>) {
  const rows = new Map<string, number>();
  function row(id: string): number {
    if (rows.has(id)) return rows.get(id)!;
    rows.set(id, 0); // A partially edited declaration may contain a cycle.
    const depth = Math.max(
      0,
      ...(parents.get(id) ?? []).map((p) => 1 + row(p)),
    );
    rows.set(id, depth);
    return depth;
  }
  ids.forEach(row);
  return rows;
}

// Reserve a single layout slot for the two independent production endpoints.
function pairContextAssets(items: GraphItem[], links: GraphLink[], pairs: { context: GraphItem; asset: GraphItem }[]): GraphView {
  const visible = new Map(items.map((item) => [item.id, item]));
  const connectors: GraphLink[] = [];
  for (const pair of pairs) {
    const context = visible.get(pair.context.id);
    const asset = visible.get(pair.asset.id);
    const anchor = context ?? asset;
    if (!anchor || (!context && !asset?.assetSelected)) continue;
    const position = { x: anchor.x, y: anchor.y };
    visible.set(pair.context.id, { ...pair.context, ...context, ...position, pairedWith: pair.asset.id });
    visible.set(pair.asset.id, { ...pair.asset, ...asset, ...position, pairedWith: pair.context.id });
    connectors.push({ from: pair.context.id, to: pair.asset.id, production: !!(context?.production || asset?.production), lateral: true, type: "straight" });
  }
  return {
    items: [...visible.values()],
    links: [...links.filter(({ from, to }) => !(visible.get(from)?.kind === "Context" && visible.get(from)?.pairedWith === to)), ...connectors],
  };
}

export function facadeGraph(
  graph: FacadeGraph,
  selected: string,
  asset?: FacadeAsset,
): GraphView {
  const producing = new Set(asset?.producerChain);
  const visible = new Set(
    graph.cards
      .filter(
        (c) =>
          c.category !== "effect" ||
          !c.productionOnly ||
          producing.has(c.id) ||
          c.id === selected,
      )
      .map((c) => c.id),
  );
  const demands = graph.edges.filter(
    (e) => e.access !== "input" && (e.from === asset?.id || e.to === selected),
  );
  // A producer may itself demand the open asset. Show that endpoint without opening its own asset.
  for (const edge of demands) visible.add(edge.to);
  const positions = declarationPositions(graph);
  const items = graph.cards.map((c) => {
    const { x, y } = positions.get(c.id)!;
    const detail =
      c.category === "effect"
        ? c.bindings.map((b) => b.name).join(" · ")
        : c.category === "asset"
          ? (c.representation ?? "")
          : "";
    return {
      ...card(c.id, c.kind, x, y, detail),
      label: c.label,
      production: producing.has(c.id),
      ...(c.category === "asset" && { assetSelected: c.id === asset?.id }),
    };
  });
  const byId = new Map(graph.cards.map((item) => [item.id, item]));
  const isProducerOnly = (id: string) => {
    const c = byId.get(id);
    return c?.category === "effect" && c.productionOnly;
  };
  const links: GraphLink[] = [];
  const reads = new Map<string, GraphLink>();
  for (const edge of graph.edges) {
    if (edge.access === "input") {
      const production = producing.has(edge.to) && (edge.from === "Root" || producing.has(edge.from));
      links.push({ ...edge, production, inChain: !isProducerOnly(edge.from) && !isProducerOnly(edge.to) });
    } else {
      const key = JSON.stringify([edge.from, edge.to]);
      const existing = reads.get(key);
      if (existing) existing.label += " · " + edge.access;
      else {
        const link = { ...edge, label: edge.access };
        reads.set(key, link);
        links.push(link);
      }
    }
  }
  const cells = new Map<string, GraphItem>(items.map(c => [c.id, c]));
  for (const entry of graph.cards) {
    if (entry.category !== "asset") continue;
    const context = cells.get(entry.producerChain.at(-1) ?? "");
    if (context?.kind !== "Context") continue;
    const output = cells.get(entry.id)!;
    const lateral = context.y === output.y && context.x === output.x;
    if (lateral) {
      context.pairedWith = output.id;
      output.pairedWith = context.id;
    }
    links.push({ from: context.id, to: output.id, access: "produces", production: true, lateral, type: "straight" });
  }
  const layout = routeFacade([...cells.values()], links);
  const highlighted = new Set(producing);
  if (asset) {
    highlighted.add(asset.id);
    for (const edge of demands) {
      highlighted.add(edge.from);
      highlighted.add(edge.to);
    }
    for (const link of links) if (link.production && (link.access === "input" || link.to === asset.id)) highlighted.add(link.from);
  }
  return {
    items: layout.items.filter(item => visible.has(item.id)).map(item => ({
      ...item,
      muted: !!asset && !highlighted.has(item.id),
      pairedWith: item.pairedWith && visible.has(item.pairedWith) ? item.pairedWith : undefined,
      ...(item.kind === "Asset" && { assetSelected: item.id === asset?.id }),
    })),
    links: layout.links.filter(link =>
      visible.has(link.from) && visible.has(link.to) &&
      (link.access === "input" || (link.access === "produces" && link.to === asset?.id) ||
        link.from === asset?.id || link.to === selected))
      .map(link => ({ ...link, muted: !!asset && (!highlighted.has(link.from) || !highlighted.has(link.to)) }))
      .sort((a, b) => Number(!!a.production) - Number(!!b.production)),
  };
}

type Branch = ConsumerChain["branches"][number];
export type AssetUse = {
  reader: string;
  owners: string[];
  accesses: string[];
  relations: AssetRelation[];
};
export type PlanAsset = {
  name: string;
  context?: string;
  production?: { anchor: string | null; steps: string[] };
  representation?: string;
  uses: AssetUse[];
};

const modeLabels = {
  onPublish: "每次发布都触发",
  onChange: "值变化才触发",
  collect: "运行来源至结束",
  delivered: "读取本次交付",
  history: "读取历史",
  latest: "读取当前值",
  await: "缺值时可等待并行发布",
} satisfies Record<AssetRelation["mode"], string>;

export function assetUseLabels(relations: AssetRelation[], accesses: string[] = []) {
  const modes = new Set(relations.map((r) => r.mode));
  const labels = Object.entries(modeLabels).filter(([mode]) => modes.has(mode as AssetRelation["mode"]))
    .map(([, label]) => label);
  return [...labels, ...accesses.filter((access) => !relations.some((r) => r.access === access))];
}

export function planAssets(data: Snapshot): PlanAsset[] {
  const effects = new Map(
    data.registrations.map(({ effect }) => [effect.name, effect]),
  );
  const providers = new Map(
    data.registrations.flatMap(({ effect }) =>
      effect.typing.kind === "Context" && effect.typing.asset
        ? [[effect.typing.asset.contract, effect] as const]
        : [],
    ),
  );
  const assets = new Map<string, PlanAsset>();
  function recordUse(
    name: string,
    reader: string,
    access: string,
    owner: string | null,
  ) {
    const provider = providers.get(name);
    const asset: PlanAsset = assets.get(name) ?? {
      name,
      context: provider?.name,
      production: data.assetSources?.[name],
      representation: provider?.typing.asset?.type,
      uses: [],
    };
    let use = asset.uses.find((item) => item.reader === reader);
    if (!use) {
      use = { reader, accesses: [], owners: [], relations: [] };
      asset.uses.push(use);
    }
    if (owner && !use.owners.includes(owner)) use.owners.push(owner);
    if (!use.accesses.includes(access)) use.accesses.push(access);
    assets.set(name, asset);
    return use;
  }
  function reads(reader: string, owner: string) {
    for (const d of effects.get(reader)?.demands ?? [])
      if (d.access === "requires" || d.access === "streams")
        recordUse(d.contract, reader, d.access, owner);
  }
  for (const c of data.chains ?? []) {
    reads(c.effect, c.effect);
    for (const b of c.branches) {
      recordUse(b.asset, b.feeds ?? c.effect, b.via, c.effect);
      if (!b.session) for (const step of b.steps) reads(step, c.effect);
    }
  }
  for (const relation of data.assetRelations ?? []) {
    const use = recordUse(relation.asset, relation.reader, relation.access, null);
    use.relations.push(relation);
  }
  return [...assets.values()];
}

export function consumerAncestors(chains: ConsumerChain[], selected: string) {
  const parents = new Map(chains.map((c) => [c.effect, c.parents]));
  const seen = new Set<string>();
  function visit(name: string) {
    if (seen.has(name)) return;
    seen.add(name);
    for (const p of parents.get(name) ?? []) visit(p.effect);
  }
  if (parents.has(selected)) visit(selected);
  return seen;
}

// A Workflow effect is the exit of its own generated consumer chain.
export function consumerLayers(chains: ConsumerChain[], exit: string) {
  const upstream = consumerAncestors(chains, exit);
  const nodes = chains.filter((c) => upstream.has(c.effect));
  const inputs = new Map(
    nodes.map((c) => [c.effect, c.parents.map((p) => p.effect)]),
  );
  const depths = levels([...inputs.keys()], inputs);
  const layers: ConsumerChain[][] = [];
  for (const node of nodes) {
    (layers[depths.get(node.effect)!] ??= []).push(node);
  }
  return layers;
}

// A nested branch supplies a step of its outer branch. Keep that relation scoped to its SDK entry.
function planBranches(chains: ConsumerChain[], asset: string) {
  const branches: { owner: string; branch: Branch }[] = [];
  for (const c of chains) {
    const visible = new Set<Branch>();
    function visit(b: Branch) {
      if (visible.has(b)) return;
      visible.add(b);
      if (!b.session) {
        for (const inner of c.branches)
          if (inner.feeds && b.steps.includes(inner.feeds)) visit(inner);
      }
      branches.push({ owner: c.effect, branch: b });
    }
    for (const b of c.branches) if (b.asset === asset) visit(b);
  }
  return branches;
}

export function planGraph(
  data: Snapshot,
  ancestors: Set<string>,
  expanded: PlanAsset[],
  assets = planAssets(data),
): GraphView {
  const chains = data.chains ?? [];
  const assetsByName = new Map(assets.map((asset) => [asset.name, asset]));
  const effects = new Map(
    data.registrations.map(({ effect }) => [effect.name, effect]),
  );
  const parents = new Map(
    chains.map((c) => [
      c.effect,
      c.parents.length ? c.parents.map((p) => p.effect) : ["Root"],
    ]),
  );
  const rows = levels(
    chains.map((c) => c.effect),
    parents,
  );
  const cards = new Map<string, GraphItem>(),
    edges = new Map<string, GraphLink>();
  const focused = new Set(ancestors),
    focusedEdges = new Set<string>();
  if (ancestors.size) focused.add("Root");
  function edge(link: GraphLink, active: boolean) {
    const key = JSON.stringify([link.from, link.to, link.access, link.label]);
    edges.set(key, link);
    if (active) focusedEdges.add(key);
  }
  cards.set("Root", card("Root", "Node", 0, 0));
  const widths = new Map<number, number>();
  for (const c of chains) {
    const row = rows.get(c.effect)!,
      lane = widths.get(row) ?? 0;
    widths.set(row, lane + 1);
    cards.set(
      c.effect,
      card(
        c.effect,
        c.kind,
        lane * 270,
        row * 220,
        declaredHandlers(effects.get(c.effect)!).join(" · "),
      ),
    );
    for (const p of c.parents.length
      ? c.parents
      : [{ effect: "Root", via: "input" } as const]) {
      const label =
        p.via === "anchor"
          ? [p.via, ...(p.for ?? []), p.through].filter(Boolean).join(" · ")
          : p.via === "select"
            ? "select"
            : undefined;
      edge(
        { from: p.effect, to: c.effect, access: p.via, label, inChain: true, anchor: p.via === "anchor" ? p : undefined },
        focused.has(c.effect),
      );
    }
  }
  const sideStart = Math.max(1, ...widths.values()) * 270;
  const occupied = new Set<number>();
  function nextRow(y: number) {
    while (occupied.has(y)) y += 110;
    return y;
  }
  function sideCard(id: string, column: number, y: number) {
    if (!cards.has(id)) {
      occupied.add(y);
      const kind = effects.get(id)?.typing.kind ?? "Asset";
      cards.set(id, {
        ...card(id, kind, sideStart + column * 240, y),
        production: true,
      });
    }
    if (ancestors.size) focused.add(id);
  }
  function production(
    asset: string,
    from: string | null,
    steps: string[],
    owner: string,
  ) {
    const anchor = from && cards.get(from);
    if (anchor) {
      anchor.shared = true;
      if (ancestors.size) focused.add(anchor.id);
    }
    const y = nextRow(cards.get(from ?? owner)?.y ?? 0);
    let column = 0;
    for (const id of [...steps, assetId(asset)]) {
      if (from && cards.has(from))
        column = Math.max(
          column,
          1 + Math.floor((cards.get(from)!.x - sideStart) / 240),
        );
      sideCard(id, column, y);
      if (from) {
        const input = edges.get(JSON.stringify([from, id, "input", undefined]));
        edge(input ? { ...input, shared: true } : { from, to: id, production: true, lateral: true }, true);
      }
      from = id;
      column++;
    }
    return { column, y };
  }
  function showBranch(owner: string, b: Branch) {
    const { column, y } = production(
      b.asset,
      b.session ? null : b.anchor,
      b.session ? [] : b.steps,
      owner,
    );
    const recipient = b.feeds ?? owner;
    if (b.feeds) sideCard(recipient, column, y);
    const use = assetsByName.get(b.asset)?.uses.find((u) => u.reader === recipient);
    if (use) delivery(b.asset, use);
  }
  // One line per asset and reader, even when several mounts or accesses connect them.
  function delivery(asset: string, use: AssetUse) {
    const mode = use.relations.find((r) => r.mode === "onPublish" || r.mode === "onChange")?.mode
      ?? use.relations[0]?.mode;
    edge(
      {
        from: assetId(asset),
        to: use.reader,
        access: use.accesses[0],
        lateral: true,
        label: assetUseLabels(use.relations, use.accesses).join(" · "),
        assetMode: mode,
      },
      true,
    );
  }
  const selectedAssets = new Set(expanded.map((asset) => assetId(asset.name)));
  // Place each selected path in click order, so adding a path leaves existing cards in place.
  for (const asset of expanded) {
    const branches = planBranches(chains, asset.name);
    if (asset.production && !branches.some(({ branch }) => branch.asset === asset.name && !branch.session)) {
      production(asset.name, asset.production.anchor, asset.production.steps, asset.uses[0]?.owners[0] ?? "Root");
    }
    for (const { owner, branch } of branches) showBranch(owner, branch);
    const id = assetId(asset.name);
    for (const u of asset.uses) {
      const y = nextRow(cards.get(u.owners[0] ?? u.reader)?.y ?? 0);
      sideCard(id, 0, y);
      sideCard(u.reader, 1, y);
      delivery(asset.name, u);
    }
  }
  const pairs = [...effects.values()].flatMap((effect) => {
    const asset = effect.typing.asset;
    if (effect.typing.kind !== "Context" || !asset) return [];
    return [{ context: card(effect.name, "Context", 0, 0, declaredHandlers(effect).join(" · ")),
      asset: { ...card(assetId(asset.contract), "Asset", 0, 0, asset.type), assetSelected: selectedAssets.has(assetId(asset.contract)) } }];
  });
  const paired = pairContextAssets([...cards.values()].map((item) => ({
      ...item,
      ...(item.id.startsWith("asset:") && { assetSelected: selectedAssets.has(item.id) }),
      muted: !!focused.size && !focused.has(item.id),
    })), [...edges].map(([key, link]) => ({
      ...link,
      muted: !!focused.size && !focusedEdges.has(key),
    })), pairs);
  const byId = new Map(paired.items.map(item => [item.id, item]));
  const nextX = new Map<number, number>();
  for (const item of paired.items.toSorted((a, b) => a.x - b.x)) {
    if (item.pairedWith && item.kind === "Asset") continue;
    item.x = Math.max(item.x, nextX.get(item.y) ?? 0);
    const asset = item.pairedWith && byId.get(item.pairedWith);
    if (asset) asset.x = item.x + contextAssetOffset;
    nextX.set(item.y, (asset ? asset.x : item.x) + cardWidth + 24);
  }
  return paired;
}

export function scriptSteps(data: Snapshot, method: string) {
  const bindings = new Map(data.bindings.map((b) => [b.method, b]));
  if (data.source === "prototype") {
    const reaches = bindings.get(method)?.reachable;
    const methods = new Set([method, ...(reaches ?? [])]);
    const calls = new Map<string, string[]>();
    for (const { caller, callee } of data.references) {
      const outgoing = calls.get(caller) ?? [];
      outgoing.push(callee);
      calls.set(caller, outgoing);
    }
    const callers = new Map<string, Set<string>>();
    // Some methods have no chain definition. Follow their explicit calls instead.
    for (const caller of methods) {
      for (const callee of calls.get(caller) ?? []) {
        if (!reaches) methods.add(callee);
        if (!methods.has(callee)) continue;
        const incoming = callers.get(callee) ?? new Set<string>();
        incoming.add(caller);
        callers.set(callee, incoming);
      }
    }
    return [...methods].map((id) => ({
      effect: bindings.get(id)?.effect ?? id,
      method: id,
      handler: bindings.get(id)?.handler ?? undefined,
      via:
        id === method
          ? "入口方法"
          : callers.has(id)
            ? `由 ${[...callers.get(id)!].join("、")} 调用`
            : `参与 ${method} 的处理`,
    }));
  }
  const seen = new Set<string>();
  const steps: {
    effect: string;
    method: string;
    handler?: string;
    via: string;
  }[] = [];
  function visit(method: string, via: string, effect?: string | null) {
    const b = bindings.get(method);
    const owner = effect ?? b?.effect ?? method;
    if (seen.has(owner)) return;
    seen.add(owner);
    if (b && via !== "session") {
      for (const p of b.before ?? []) visit(p.method, p.kind, p.effect);
      if (b.raw) visit(b.raw.method, b.raw.kind, b.raw.effect);
    }
    steps.push({
      effect: owner,
      method,
      via,
      handler: via === "session" ? undefined : (b?.handler ?? undefined),
    });
  }
  visit(method, "入口方法");
  return steps;
}
