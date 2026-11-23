import {
  declaredHandlers,
  type ConsumerChain,
  type FacadeAsset,
  type FacadeGraph,
  type Snapshot,
} from "./console-model";
import {
  assetId,
  type GraphItem,
  type GraphLink,
  type GraphView,
} from "./chain-view";
import { routeFacade } from "./facade-routes";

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
  const inputs = graph.edges.filter(
    (e) => e.access === "input" && visible.has(e.from) && visible.has(e.to),
  );
  const parents = new Map<string, string[]>();
  for (const edge of inputs) parents.set(edge.to, [edge.from]);
  const cards = graph.cards.filter((c) => visible.has(c.id));
  const rows = levels(
    cards.filter((c) => c.category !== "asset").map((c) => c.id),
    parents,
  );
  const assetRow = 1 + Math.max(0, ...rows.values());
  const lanes = new Map<number, number>();
  const items = cards.map((c) => {
    const row = c.category === "asset" ? assetRow : rows.get(c.id)!;
    const lane = lanes.get(row) ?? 0;
    lanes.set(row, lane + 1);
    const detail =
      c.category === "effect"
        ? c.bindings.map((b) => b.name).join(" · ")
        : c.category === "asset"
          ? (c.representation ?? "")
          : "";
    return {
      ...card(c.id, c.kind, lane, row, detail),
      label: c.label,
      production: producing.has(c.id),
    };
  });
  const links: GraphLink[] = [...inputs, ...demands].map((edge) => ({
    ...edge,
    label: edge.access === "input" ? undefined : edge.access,
    production:
      edge.access === "input" &&
      producing.has(edge.from) &&
      producing.has(edge.to),
  }));
  const provider = asset?.producerChain.at(-1);
  if (asset && provider)
    links.push({
      from: provider,
      to: asset.id,
      label: "产出",
      production: true,
    });
  return routeFacade(items, links);
}

type Branch = ConsumerChain["branches"][number];
export type PlanAsset = {
  name: string;
  production?: { anchor: string | null; steps: string[] };
  representation?: string;
  continuous: boolean;
  uses: { reader: string; access: string; owner: string }[];
};

export function planAssets(data: Snapshot): PlanAsset[] {
  const effects = new Map(
    data.registrations.map(({ effect }) => [effect.name, effect]),
  );
  const providers = new Map(
    data.registrations.flatMap(({ effect }) =>
      effect.typing.asset
        ? [[effect.typing.asset.contract, effect.typing] as const]
        : [],
    ),
  );
  const assets = new Map<string, PlanAsset>();
  function recordUse(
    name: string,
    reader: string,
    access: string,
    owner: string,
  ) {
    const provider = providers.get(name);
    const asset = assets.get(name) ?? {
      name,
      production: data.assetSources?.[name],
      representation: provider?.asset?.type,
      continuous: provider?.stream === true,
      uses: [],
    };
    if (
      !asset.uses.some(
        (u) => u.reader === reader && u.access === access && u.owner === owner,
      )
    )
      asset.uses.push({ reader, access, owner });
    assets.set(name, asset);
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
): GraphView {
  const chains = data.chains ?? [];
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
  const deliveries = new Set<string>();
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
    deliveries.add(JSON.stringify([b.asset, recipient, b.via]));
    edge(
      {
        from: assetId(b.asset),
        to: recipient,
        access: b.via,
        lateral: true,
        label: b.session ? "会话" : b.via,
        session: b.session,
      },
      true,
    );
  }
  const selectedAssets = new Set(expanded.map((asset) => assetId(asset.name)));
  // Place each selected path in click order, so adding a path leaves existing cards in place.
  for (const asset of expanded) {
    const branches = planBranches(chains, asset.name);
    if (asset.production && !branches.some(({ branch }) => branch.asset === asset.name && !branch.session)) {
      production(asset.name, asset.production.anchor, asset.production.steps, asset.uses[0]?.owner ?? "Root");
    }
    for (const { owner, branch } of branches) showBranch(owner, branch);
    const id = assetId(asset.name);
    for (const u of asset.uses) {
      if (deliveries.has(JSON.stringify([asset.name, u.reader, u.access])))
        continue;
      // Passive reads and stream deliveries have no producer invocation in this entry.
      const y = nextRow(cards.get(u.owner)?.y ?? 0);
      sideCard(id, 0, y);
      sideCard(u.reader, 1, y);
      edge(
        {
          from: id,
          to: u.reader,
          access: u.access,
          label: u.access,
          lateral: true,
        },
        true,
      );
    }
  }
  return {
    items: [...cards.values()].map((item) => ({
      ...item,
      ...(item.id.startsWith("asset:") && { assetSelected: selectedAssets.has(item.id) }),
      muted: !!focused.size && !focused.has(item.id),
    })),
    links: [...edges].map(([key, link]) => ({
      ...link,
      muted: !!focused.size && !focusedEdges.has(key),
    })),
  };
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
