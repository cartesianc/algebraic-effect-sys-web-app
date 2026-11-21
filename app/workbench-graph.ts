import { declaredHandlers, type Effect, type Snapshot } from "./console-model";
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
  effects: Effect[],
  producer: Effect[] = [],
): GraphView {
  const parents = new Map(
    effects.map((e) => [e.name, e.input === "None" ? [] : [e.input]]),
  );
  const rows = levels(
    effects.map((e) => e.name),
    parents,
  );
  const items = [card("Root", "Node", 0, 0)],
    links: GraphLink[] = [];
  const lanes = new Map<number, number>([[0, 1]]);
  const assets = new Map<string, string>();
  for (const e of effects) {
    const row = rows.get(e.name)!,
      lane = lanes.get(row) ?? 0;
    lanes.set(row, lane + 1);
    items.push(
      card(
        e.name,
        e.typing.kind,
        lane * 255,
        row * 150,
        declaredHandlers(e).join(" · "),
      ),
    );
    if (e.input !== "None")
      links.push({ from: e.input, to: e.name, access: "input" });
    const a = e.typing.asset;
    if (a) assets.set(a.contract, a.type);
    for (const d of e.demands)
      if (!assets.has(d.contract)) assets.set(d.contract, "");
    for (const { access, contract } of e.demands) {
      links.push({
        from: assetId(contract),
        to: e.name,
        label: access,
        access,
        type: access === "requires" ? "detour" : undefined,
      });
    }
  }
  const y = (1 + Math.max(0, ...rows.values())) * 150;
  [...assets].forEach(([name, type], i) =>
    items.push(card(assetId(name), "Asset", i * 255, y, type)),
  );
  const producing = new Set(producer.map((e) => e.name));
  for (const item of items) item.production = producing.has(item.id);
  for (const link of links)
    link.production = producing.has(link.from) && producing.has(link.to);
  return { items, links };
}

export function planGraph(data: Snapshot, selected: string | null): GraphView {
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
  const focused = new Set<string>(),
    focusedEdges = new Set<string>();
  const byName = new Map(chains.map((c) => [c.effect, c]));
  function focus(name: string) {
    if (focused.has(name)) return;
    focused.add(name);
    for (const parent of parents.get(name) ?? []) focus(parent);
  }
  if (selected && byName.has(selected)) focus(selected);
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
  for (const c of chains) {
    const active = focused.has(c.effect);
    for (const b of c.branches) {
      const steps = b.session ? [] : b.steps;
      let from = b.session ? null : b.anchor;
      let y = cards.get(b.anchor ?? c.effect)?.y ?? 0;
      while (occupied.has(y)) y += 110;
      occupied.add(y);
      let column = 0;
      for (const id of [...steps, assetId(b.asset)]) {
        if (!cards.has(id)) {
          const kind = effects.get(id)?.typing.kind ?? "Asset";
          cards.set(id, {
            ...card(id, kind, sideStart + column * 240, y),
            production: true,
          });
        }
        if (active) focused.add(id);
        if (from)
          edge({ from, to: id, production: true, lateral: true }, active);
        from = id;
        column++;
      }
      const recipient = b.feeds ?? c.effect;
      if (active) focused.add(recipient);
      edge(
        {
          from: assetId(b.asset),
          to: recipient,
          access: b.via,
          label: b.session ? "会话" : b.via,
          session: b.session,
        },
        active,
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
      handler: via === "session" ? undefined : b?.handler,
    });
  }
  visit(method, "入口");
  return steps;
}
