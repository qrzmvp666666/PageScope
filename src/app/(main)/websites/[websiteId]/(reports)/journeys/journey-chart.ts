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

export function buildJourney(rows: JourneyTransition[], steps: number, limit = 6) {
  const totals = Array.from({ length: steps }, () => new Map<string, number>());
  for (const row of rows) {
    if (row.step < 1 || row.step > steps || row.count <= 0) continue;
    totals[row.step - 1].set(row.source, (totals[row.step - 1].get(row.source) || 0) + row.count);
    if (row.target === null && row.step < steps) {
      totals[row.step].set(EXIT, (totals[row.step].get(EXIT) || 0) + row.count);
    }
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
      .sort((a, b) => (a[0] === EXIT ? 1 : b[0] === EXIT ? -1 : b[1] - a[1]))
      .map(
        ([page, count]) =>
          ({
            id: key(step, page),
            page,
            step,
            count,
            kind: page === EXIT ? 'exit' : page === OTHER ? 'other' : 'page',
            x: 24 + step * 310,
            y: 0,
            height: 0,
            color: '',
          }) as PathNode,
      );
  });
  const total = [...(totals[0]?.values() || [])].reduce((a, b) => a + b, 0);
  const height = 620;
  // One common scale keeps ribbons and nodes quantitatively comparable across columns.
  const scale =
    Math.max(1, height - 70 - Math.max(...columns.map(c => c.length), 1) * 42) / Math.max(total, 1);
  const colors = new Map<string, string>();
  for (const column of columns) {
    let y = 56;
    for (const node of column) {
      if (!colors.has(node.page)) colors.set(node.page, COLORS[colors.size % COLORS.length]);
      node.color =
        node.kind === 'exit'
          ? '#999ca5'
          : node.kind === 'other'
            ? '#a8a9be'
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
    const target = lookup.get(key(row.step, mapped(row.step, row.target ?? EXIT)));
    if (!source || !target) continue;
    const id = JSON.stringify([source.id, target.id]);
    const previous = edges.get(id);
    edges.set(id, { source, target, count: (previous?.count || 0) + row.count });
  }
  const offsets = new Map<string, number>();
  const links: PathLink[] = [...edges.values()]
    .sort((a, b) => a.source.y - b.source.y || a.target.y - b.target.y)
    .map(edge => {
      const { source, target, count } = edge;
      const sy = source.y + (offsets.get(`s${source.id}`) || 0);
      const ty = target.y + (offsets.get(`t${target.id}`) || 0);
      const h = count * scale;
      offsets.set(`s${source.id}`, sy - source.y + h);
      offsets.set(`t${target.id}`, ty - target.y + h);
      const x = source.x + 154,
        tx = target.x,
        mid = (x + tx) / 2;
      return {
        ...edge,
        path: `M${x},${sy} C${mid},${sy} ${mid},${ty} ${tx},${ty} L${tx},${ty + h} C${mid},${ty + h} ${mid},${sy + h} ${x},${sy + h} Z`,
      };
    });
  return { columns, nodes, links, total, height, width: steps * 310 - 100 };
}

export const pageLabel = (node: PathNode) =>
  node.kind === 'exit' ? 'Exit / no next page' : node.kind === 'other' ? 'Other pages' : node.page;
