import {
  cardWidth,
  contextAssetOffset,
  expandedCardHeight,
  type FacadePort,
  type GraphItem,
  type GraphLink,
  type GraphView,
} from "./chain-view";
import type { FacadeGraph } from "./console-model";

// Group the Input branches first so their bounds determine the asset rows.
export function declarationPositions(graph: FacadeGraph) {
  const positions = new Map<string, { x: number; y: number }>();
  const main = graph.cards.filter(c => c.category === "root" || (c.category === "effect" && !c.productionOnly));
  const mainIds = new Set(main.map(c => c.id));
  const children = new Map<string, string[]>(), hasParent = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.access !== "input" || !mainIds.has(edge.from) || !mainIds.has(edge.to)) continue;
    const siblings = children.get(edge.from) ?? [];
    siblings.push(edge.to);
    children.set(edge.from, siblings);
    hasParent.add(edge.to);
  }
  let nextColumn = 0, depth = 0;
  function place(id: string, row: number) {
    if (positions.has(id)) return;
    const here = { x: nextColumn, y: row };
    positions.set(id, here);
    depth = Math.max(depth, row);
    const first = nextColumn;
    const siblings = [...(children.get(id) ?? [])];
    if (siblings.length > 2) {
      const branching = siblings.findIndex(child => children.has(child));
      if (branching >= 0) {
        const middle = Math.floor(siblings.length / 2);
        const [branch] = siblings.splice(branching, 1);
        siblings.splice(middle, 0, branch);
      }
    }
    for (const child of siblings) place(child, row + 1);
    if (nextColumn === first) nextColumn++;
    here.x = Math.round((first + nextColumn - 1) / 2);
  }
  const chain = main.filter(c => c.category === "root" || hasParent.has(c.id) || children.has(c.id));
  for (const c of chain) if (!hasParent.has(c.id)) place(c.id, 0);
  for (const c of chain) place(c.id, 0); // Include incomplete declarations with cycles.
  const width = Math.max(1, nextColumn);
  const occupied = new Set([...positions.values()].map(p => p.y * width + p.x));
  let slot = 0;
  for (const c of main) {
    if (positions.has(c.id)) continue;
    while (occupied.has(slot)) slot++;
    const y = Math.floor(slot / width);
    positions.set(c.id, { x: slot % width, y });
    depth = Math.max(depth, y);
    slot++;
  }
  const assets = graph.cards.filter(c => c.category === "asset");
  // One intervening slot lets a Context appear beside any selected asset.
  const perRow = Math.ceil(width / 2);
  const firstAssetColumn = (width - 1) % 2;
  const contexts = new Set(graph.cards.filter(c => c.kind === "Context").map(c => c.id));
  let producerIndex = 0;
  for (const [index, asset] of assets.entries()) {
    const position = { x: firstAssetColumn + (index % perRow) * 2, y: depth + 1 + Math.floor(index / perRow) };
    positions.set(asset.id, position);
    const context = asset.producerChain.at(-1);
    if (context && contexts.has(context) && !positions.has(context)) positions.set(context, position);
  }
  for (const c of graph.cards) {
    if (positions.has(c.id)) continue;
    positions.set(c.id, {
      x: producerIndex % width,
      y: depth + 1 + Math.ceil(assets.length / perRow) + Math.floor(producerIndex / width),
    });
    producerIndex++;
  }
  return positions;
}

type Interval = [number, number];
type Tracks = Interval[][];

// Segments may reuse a track only when their occupied intervals are disjoint.
function reserve(tracks: Tracks, start: number, end: number) {
  const range: Interval = [Math.min(start, end), Math.max(start, end)];
  let lane = tracks.findIndex((used) =>
    used.every(([a, b]) => b < range[0] || a > range[1]),
  );
  if (lane < 0) lane = tracks.length;
  (tracks[lane] ??= []).push(range);
  return lane;
}

// Input positions are column and row indices. All turns are placed in the gaps
// between cards, including the space an expanded card can occupy.
export function routeFacade(cells: GraphItem[], links: GraphLink[]): GraphView {
  const nodes = new Map(cells.map((c) => [c.id, c]));
  const offset = (c: GraphItem) => c.pairedWith && c.kind === "Context" ? -contextAssetOffset : 0;
  const columns = Array.from(
    { length: 1 + Math.max(-1, ...cells.map((c) => c.x)) },
    () => ({ x: 0, width: cardWidth, tracks: [] as Tracks }),
  );
  const gaps = Array.from(
    { length: 1 + Math.max(-1, ...cells.map((c) => c.y)) },
    () => ({ y: 0, tracks: [] as Tracks }),
  );
  const ports = new Map<string, { port: FacadePort; otherColumn: number }[]>();
  function endpoint(
    id: string,
    cell: GraphItem,
    other: GraphItem,
    top: boolean,
  ) {
    const gap = top ? cell.y - 1 : cell.y;
    const port: FacadePort = { id, side: top ? "top" : "bottom", offset: 0 };
    const key = cell.x + "/" + gap + "/" + offset(cell);
    const group = ports.get(key) ?? [];
    group.push({ port, otherColumn: other.x });
    ports.set(key, group);
    return { cell, gap, port };
  }
  const wires = links.flatMap((link, index) => {
    const from = nodes.get(link.from),
      to = nodes.get(link.to);
    if (!from || !to || link.lateral) return [];
    const source = endpoint("out-" + index, from, to, to.y < from.y);
    const target = endpoint("in-" + index, to, from, from.y < to.y);
    const column = from.x > to.x ? from.x - 1 : from.x;
    const lane =
      source.gap === target.gap
        ? undefined
        : reserve(columns[column].tracks, source.gap, target.gap);
    return [{ link, source, target, column, lane }];
  });
  for (const group of ports.values()) {
    group.sort(
      (a, b) =>
        a.port.side.localeCompare(b.port.side) || a.otherColumn - b.otherColumn,
    );
    group.forEach(({ port }, index) => {
      port.offset = 10 + ((cardWidth - 20) * (index + 0.5)) / group.length;
    });
  }
  let x = 0;
  for (const column of columns) {
    column.x = x;
    x += column.width + Math.max(72, 44 + 12 * column.tracks.length);
  }

  // Siblings sharing an Input read as one fork. Reserve its full span before
  // routing asset dependencies so those wires cannot reuse the fork's track.
  const forks = new Map<string, { gap: number; min: number; max: number; track: number }>();
  for (const { link, source, target } of wires) {
    if (!link.inChain || source.gap !== target.gap || source.cell.y >= target.cell.y) continue;
    source.port.offset = target.port.offset = cardWidth / 2;
    const sx = columns[source.cell.x].x + source.port.offset;
    const tx = columns[target.cell.x].x + target.port.offset;
    const fork = forks.get(link.from) ?? { gap: source.gap, min: sx, max: sx, track: 0 };
    fork.min = Math.min(fork.min, tx);
    fork.max = Math.max(fork.max, tx);
    forks.set(link.from, fork);
  }
  for (const fork of forks.values()) fork.track = reserve(gaps[fork.gap].tracks, fork.min - 5, fork.max + 5);
  const runs = wires.map(({ link, source, target, column, lane }) => {
    const sx = columns[source.cell.x].x + offset(source.cell) + source.port.offset;
    const tx = columns[target.cell.x].x + offset(target.cell) + target.port.offset;
    const gutter =
      lane === undefined
        ? undefined
        : columns[column].x + columns[column].width + 22 + lane * 12;
    const firstEnd = gutter ?? tx;
    const labelFirst =
      gutter === undefined || Math.abs(firstEnd - sx) >= Math.abs(tx - gutter);
    const labelX = labelFirst ? (sx + firstEnd) / 2 : (firstEnd + tx) / 2;
    function track(gap: number, a: number, b: number, labeled: boolean) {
      const radius = labeled && link.label ? 7 + 3.5 * link.label.length : 0;
      return reserve(
        gaps[gap].tracks,
        Math.min(a, b, labeled ? labelX - radius : a) - 5,
        Math.max(a, b, labeled ? labelX + radius : b) + 5,
      );
    }
    const fork = link.inChain && source.gap === target.gap && source.cell.y < target.cell.y ? forks.get(link.from) : undefined;
    const start = fork?.track ?? track(source.gap, sx, firstEnd, labelFirst);
    const end =
      gutter === undefined ? start : track(target.gap, gutter, tx, !labelFirst);
    return { link, source, target, start, end, gutter, labelX, labelFirst };
  });
  let y = 0;
  for (const gap of gaps) {
    gap.y = y;
    y += expandedCardHeight + 30 + Math.max(1, gap.tracks.length) * 22;
  }
  const trackY = (gap: number, lane: number) =>
    gaps[gap].y + expandedCardHeight + 18 + lane * 22;
  return {
    items: cells.map((c) => ({ ...c, x: columns[c.x].x + offset(c), y: gaps[c.y].y })),
    links: [...links.filter(link => link.lateral), ...runs.map(
      ({ link, source, target, start, end, gutter, labelX, labelFirst }) => {
        const startY = trackY(source.gap, start),
          endY = trackY(target.gap, end);
        return {
          ...link,
          route: {
            source: source.port,
            target: target.port,
            startY,
            endY,
            gutter,
            labelX,
            labelY: labelFirst ? startY : endY,
          },
        };
      },
    )],
  };
}
