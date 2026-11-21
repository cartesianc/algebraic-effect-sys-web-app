import {
  declaredHandlers,
  type ConsumerChain,
  type FacadeGraph,
  type Snapshot,
} from "./console-model";
import {
  assetId,
  type GraphItem,
  type GraphLink,
  type GraphView,
} from "./chain-view";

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
  producer: string[] = [],
): GraphView {
  const parents = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.access === "input") parents.set(edge.to, [edge.from]);
  }
  const rows = levels(
    graph.cards.filter((c) => c.category !== "asset").map((c) => c.id),
    parents,
  );
  const assetRow = 1 + Math.max(0, ...rows.values());
  const producing = new Set(producer);
  const lanes = new Map<number, number>();
  const items = graph.cards.map((c) => {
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
      ...card(c.id, c.kind, lane * 255, row * 150, detail),
      label: c.label,
      production: producing.has(c.id),
    };
  });
  const links: GraphLink[] = graph.edges.map((edge) => ({
    ...edge,
    label: edge.access === "input" ? undefined : edge.access,
    type: edge.access === "requires" ? "detour" : undefined,
    production: producing.has(edge.from) && producing.has(edge.to),
  }));
  return { items, links };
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

// A nested branch supplies a step of its outer branch. Keep that relation scoped to its SDK entry.
export function expandPlanAsset(chains: ConsumerChain[], asset: PlanAsset) {
  const branches: { owner: string; branch: Branch }[] = [];
  const focus = new Set([assetId(asset.name)]);
  for (const c of chains) {
    const visible = new Set<Branch>();
    function visit(b: Branch) {
      if (visible.has(b)) return;
      visible.add(b);
      if (!b.session) {
        if (b.anchor) focus.add(b.anchor);
        b.steps.forEach((step) => focus.add(step));
        for (const inner of c.branches)
          if (inner.feeds && b.steps.includes(inner.feeds)) visit(inner);
      }
      focus.add(assetId(b.asset));
      focus.add(b.feeds ?? c.effect);
      branches.push({ owner: c.effect, branch: b });
    }
    for (const b of c.branches) if (b.asset === asset.name) visit(b);
  }
  asset.uses.forEach((u) => focus.add(u.reader));
  if (
    asset.production &&
    !branches.some(
      ({ branch }) => branch.asset === asset.name && !branch.session,
    )
  ) {
    if (asset.production.anchor) focus.add(asset.production.anchor);
    asset.production.steps.forEach((step) => focus.add(step));
  }
  return { asset, branches, focus: [...focus] };
}

export function planGraph(
  data: Snapshot,
  ancestors: Set<string>,
  expanded: ReturnType<typeof expandPlanAsset> | null,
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
        { from: p.effect, to: c.effect, access: p.via, label, inChain: true },
        focused.has(c.effect),
      );
    }
  }
  const sideStart = Math.max(1, ...widths.values()) * 270;
  const occupied = new Set<number>();
  const deliveries = new Set<string>();
  function sideCard(id: string, column: number, y: number) {
    if (!cards.has(id)) {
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
    if (anchor) anchor.shared = true;
    let y = cards.get(from ?? owner)?.y ?? 0;
    while (occupied.has(y)) y += 110;
    occupied.add(y);
    let column = 0;
    for (const id of [...steps, assetId(asset)]) {
      if (from && cards.has(from))
        column = Math.max(
          column,
          1 + Math.floor((cards.get(from)!.x - sideStart) / 240),
        );
      sideCard(id, column, y);
      if (from) edge({ from, to: id, production: true, lateral: true }, true);
      from = id;
      column++;
    }
    return { column, y };
  }
  if (
    expanded?.asset.production &&
    !expanded.branches.some(
      ({ branch }) => branch.asset === expanded.asset.name && !branch.session,
    )
  ) {
    const { asset } = expanded;
    production(
      asset.name,
      expanded.asset.production.anchor,
      expanded.asset.production.steps,
      asset.uses[0]?.owner ?? "Root",
    );
  }
  for (const { owner, branch: b } of expanded?.branches ?? []) {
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
  if (expanded) {
    const asset = expanded.asset;
    const id = assetId(asset.name);
    for (const u of asset.uses) {
      if (deliveries.has(JSON.stringify([asset.name, u.reader, u.access])))
        continue;
      // Passive reads and stream deliveries have no producer invocation in this entry.
      const y = cards.get(u.owner)?.y ?? 0;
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
    const calls = bindings.get(method)?.reachable ?? [
      method,
      ...data.references
        .filter((r) => r.caller === method)
        .map((r) => r.callee),
    ];
    return [...new Set(calls)].map((id) => ({
      effect: bindings.get(id)?.effect ?? id,
      method: id,
      handler: bindings.get(id)?.handler ?? undefined,
      via: id === method ? "入口" : "可达方法",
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
  visit(method, "入口");
  return steps;
}
