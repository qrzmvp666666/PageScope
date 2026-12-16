import type { JourneyTransition } from '@/queries/sql/reports/getJourney';

export interface PathNode {
  id: string;
  page: string;
  step: number;
  count: number;
  kind: 'page' | 'other' | 'exit';
  x: number;
  y: number;
  height: number;
  color: string;
}
export interface PathLink {
  source: PathNode;
  target: PathNode;
  count: number;
  path: string;
}
const COLORS = ['#6195ef', '#54bca7', '#b08be1', '#e5b35e', '#e581a3', '#61b8d5'];
const key = (step: number, page: string) => JSON.stringify([step, page]);
const OTHER = '\u0000other';
const EXIT = '\u0000exit';

export function buildJourney(
  rows: JourneyTransition[],
  steps: number,
  limit = 6,
  sankey = false,
  fixedSteps = false,
  stages?: number[],
) {
  const nodeWidth = sankey ? 8 : 154;
  const columnWidth = sankey ? 210 : 310;
  const totals = Array.from({ length: steps }, () => new Map<string, number>());
  for (const row of rows) {
    if (row.step < 1 || row.step > steps || row.count <= 0) continue;
    totals[row.step - 1].set(row.source, (totals[row.step - 1].get(row.source) || 0) + row.count);
    if (!sankey && row.target === null && row.step < steps) {
      totals[row.step].set(EXIT, (totals[row.step].get(EXIT) || 0) + row.count);
    }
  }
  if (fixedSteps) {
    // Include all alternatives even before the first conversion.
    (stages ?? totals.map((_, i) => i)).forEach((stage, index) => {
      const values = totals[stage];
      if (!values.has(String(index))) values.set(String(index), 0);
    });
  }
  const retained = totals.map(
    values =>
      new Set(
        [...values.entries()]
          .filter(([page]) => page !== EXIT)
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, limit)
          .map(([page]) => page),
      ),
  );
  const mapped = (step: number, page: string) =>
    page === EXIT || retained[step].has(page) ? page : OTHER;
  const columns = totals.map((values, step) => {
    const grouped = new Map<string, number>();
    for (const [page, count] of values) {
      const name = mapped(step, page);
      grouped.set(name, (grouped.get(name) || 0) + count);
    }
    return [...grouped.entries()]
      .sort((a, b) =>
        fixedSteps
          ? Number(a[0]) - Number(b[0])
          : a[0] === EXIT
            ? 1
            : b[0] === EXIT
              ? -1
              : b[1] - a[1],
      )
      .map(
        ([page, count]) =>
          ({
            id: key(step, page),
            page,
            step,
            count,
            kind: page === EXIT ? 'exit' : page === OTHER ? 'other' : 'page',
            x: 24 + step * columnWidth,
            y: 0,
            height: 0,
            color: '',
          }) as PathNode,
      );
  });
  const total = [...(totals[0]?.values() || [])].reduce((a, b) => a + b, 0);
  let height = sankey ? Math.max(390, Math.max(...columns.map(c => c.length), 1) * 64 + 70) : 620;
  // One common scale keeps ribbons and nodes quantitatively comparable across columns.
  const scale =
    Math.max(1, height - 70 - Math.max(...columns.map(c => c.length), 1) * 42) / Math.max(total, 1);
  const colors = new Map<string, string>();
  for (const column of columns) {
    const columnHeight =
      column.reduce((sum, node) => sum + node.count * scale, 0) +
      Math.max(0, column.length - 1) * 42;
    let y = sankey ? 56 + Math.max(0, (height - 76 - columnHeight) / 2) : 56;
    for (const node of column) {
      if (!colors.has(node.page)) colors.set(node.page, COLORS[colors.size % COLORS.length]);
      node.color =
        node.kind === 'exit'
          ? '#999ca5'
          : node.kind === 'other'
            ? '#a8a9be'
            : sankey
              ? '#65bfb5'
              : colors.get(node.page) || COLORS[0];
      node.y = y;
      node.height = node.count * scale;
      y += node.height + 42;
    }
  }
  const nodes = columns.flat();
  const lookup = new Map(nodes.map(n => [n.id, n]));
  const edges = new Map<string, { source: PathNode; target: PathNode; count: number }>();
  for (const row of rows) {
    if (row.step < 1 || row.step >= steps || row.count <= 0) continue;
    const source = lookup.get(key(row.step - 1, mapped(row.step - 1, row.source)));
    const targetStep = fixedSteps ? (stages?.[Number(row.target)] ?? Number(row.target)) : row.step;
    if (row.target === null && fixedSteps) continue;
    if (targetStep < row.step || targetStep >= steps || !Number.isInteger(targetStep)) continue;
    const target = lookup.get(key(targetStep, mapped(targetStep, row.target ?? EXIT)));
    if (!source || !target) continue;
    const id = JSON.stringify([source.id, target.id]);
    const previous = edges.get(id);
    edges.set(id, { source, target, count: (previous?.count || 0) + row.count });
  }
  // Route skip-step branches below the stage band rather than through
  // unrelated nodes. Reuse lanes when their horizontal ranges do not overlap.
  const bypass = new Map<string, number>();
  if (fixedSteps) {
    const lanes: { end: number; height: number; edges: string[] }[] = [];
    for (const [id, edge] of [...edges.entries()].sort(
      (a, b) => a[1].source.step - b[1].source.step || a[1].target.step - b[1].target.step,
    )) {
      if (edge.target.step <= edge.source.step + 1) continue;
      let lane = lanes.find(lane => lane.end <= edge.source.step);
      if (!lane) {
        lane = { end: 0, height: 0, edges: [] };
        lanes.push(lane);
      }
      lane.end = edge.target.step;
      lane.height = Math.max(lane.height, edge.count * scale);
      lane.edges.push(id);
    }
    let y = Math.max(...nodes.map(node => node.y + node.height), 56) + 36;
    for (const lane of lanes) {
      lane.edges.forEach(id => {
        bypass.set(id, y);
      });
      y += lane.height + 24;
    }
    if (lanes.length) height = Math.max(height, y + 20);
  }
  const outgoing = new Map<string, number>();
  const incoming = new Map<string, number>();
  for (const edge of edges.values()) {
    outgoing.set(edge.source.id, (outgoing.get(edge.source.id) || 0) + 1);
    incoming.set(edge.target.id, (incoming.get(edge.target.id) || 0) + 1);
  }
  const offsets = new Map<string, number>();
  if (sankey) {
    // Keep visible traffic centered when unobserved continuations are not drawn.
    const volumes = new Map<string, number>();
    for (const edge of edges.values()) {
      for (const id of [`s${edge.source.id}`, `t${edge.target.id}`]) {
        volumes.set(id, (volumes.get(id) || 0) + edge.count * scale);
      }
    }
    for (const node of nodes) {
      for (const id of [`s${node.id}`, `t${node.id}`]) {
        offsets.set(id, Math.max(0, (node.height - (volumes.get(id) || 0)) / 2));
      }
    }
  }
  const links: PathLink[] = [...edges.values()]
    .sort((a, b) => a.source.y - b.source.y || a.target.y - b.target.y)
    .map(edge => {
      const { source, target, count } = edge;
      // A one-to-one segment is a conversion envelope: smoothly taper between
      // stage totals. Branches and merges retain count-scaled, separate ribbons.
      const taper =
        sankey &&
        target.step === source.step + 1 &&
        outgoing.get(source.id) === 1 &&
        incoming.get(target.id) === 1;
      const sy = taper ? source.y : source.y + (offsets.get(`s${source.id}`) || 0);
      const ty = taper ? target.y : target.y + (offsets.get(`t${target.id}`) || 0);
      const h = count * scale;
      const sourceHeight = taper ? source.height : h;
      const targetHeight = taper ? target.height : h;
      offsets.set(`s${source.id}`, sy - source.y + h);
      offsets.set(`t${target.id}`, ty - target.y + h);
      const x = source.x + nodeWidth,
        tx = target.x,
        mid = (x + tx) / 2;
      const laneY = bypass.get(JSON.stringify([source.id, target.id]));
      const path =
        laneY === undefined
          ? `M${x},${sy} C${mid},${sy} ${mid},${ty} ${tx},${ty} L${tx},${ty + targetHeight} C${mid},${ty + targetHeight} ${mid},${sy + sourceHeight} ${x},${sy + sourceHeight} Z`
          : `M${x},${sy} C${x + 70},${sy} ${x + 70},${laneY} ${x + 140},${laneY} L${tx - 140},${laneY} C${tx - 70},${laneY} ${tx - 70},${ty} ${tx},${ty} L${tx},${ty + h} C${tx - 70},${ty + h} ${tx - 70},${laneY + h} ${tx - 140},${laneY + h} L${x + 140},${laneY + h} C${x + 70},${laneY + h} ${x + 70},${sy + h} ${x},${sy + h} Z`;
      return {
        ...edge,
        path,
      };
    });
  return {
    columns,
    nodes,
    links,
    total,
    height,
    nodeWidth,
    columnWidth,
    width: sankey ? steps * columnWidth + 20 : steps * 310 - 100,
  };
}

export const pageLabel = (node: PathNode) =>
  node.kind === 'exit' ? 'Exit / no next page' : node.kind === 'other' ? 'Other pages' : node.page;
