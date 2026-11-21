import {
  cardWidth,
  expandedCardHeight,
  type FacadePort,
  type GraphItem,
  type GraphLink,
  type GraphView,
} from "./chain-view";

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
  const columns = Array.from(
    { length: 1 + Math.max(-1, ...cells.map((c) => c.x)) },
    () => ({ x: 0, tracks: [] as Tracks }),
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
    const key = cell.x + "/" + gap;
    const group = ports.get(key) ?? [];
    group.push({ port, otherColumn: other.x });
    ports.set(key, group);
    return { cell, gap, port };
  }
  const wires = links.flatMap((link, index) => {
    const from = nodes.get(link.from),
      to = nodes.get(link.to);
    if (!from || !to) return [];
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
    x += cardWidth + Math.max(72, 44 + 12 * column.tracks.length);
  }

  const runs = wires.map(({ link, source, target, column, lane }) => {
    const sx = columns[source.cell.x].x + source.port.offset;
    const tx = columns[target.cell.x].x + target.port.offset;
    const gutter =
      lane === undefined
        ? undefined
        : columns[column].x + cardWidth + 22 + lane * 12;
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
    const start = track(source.gap, sx, firstEnd, labelFirst);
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
    items: cells.map((c) => ({ ...c, x: columns[c.x].x, y: gaps[c.y].y })),
    links: runs.map(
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
    ),
  };
}
