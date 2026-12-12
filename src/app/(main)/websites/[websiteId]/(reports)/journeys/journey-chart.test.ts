import { expect, test } from 'vitest';
import { buildJourney } from './journey-chart';

test('preserves total traffic, weighted links, exits and revisits', () => {
  const graph = buildJourney(
    [
      { step: 1, source: '/', target: '/pricing', count: 8 },
      { step: 1, source: '/', target: null, count: 2 },
      { step: 2, source: '/pricing', target: '/', count: 5 },
      { step: 2, source: '/pricing', target: null, count: 3 },
      { step: 3, source: '/', target: null, count: 5 },
    ],
    3,
  );
  expect(graph.total).toBe(10);
  expect(graph.columns[1].find(n => n.kind === 'exit')?.count).toBe(2);
  expect(graph.columns[2].find(n => n.kind === 'exit')?.count).toBe(3);
  expect(graph.nodes.filter(n => n.page === '/')).toHaveLength(2);
  for (const node of graph.nodes.filter(n => n.step < 2 && n.kind !== 'exit')) {
    expect(graph.links.filter(l => l.source.id === node.id).reduce((n, l) => n + l.count, 0)).toBe(
      node.count,
    );
  }
  expect(graph.links.every(l => !l.path.includes('NaN'))).toBe(true);
});

test('groups long tail without dropping or double counting traffic', () => {
  const graph = buildJourney(
    Array.from({ length: 120 }, (_, i) => ({
      step: 1,
      source: '/',
      target: `/page-${i}`,
      count: 1,
    })).concat(
      Array.from({ length: 120 }, (_, i) => ({
        step: 2,
        source: `/page-${i}`,
        target: null,
        count: 1,
      })),
    ),
    2,
    4,
  );
  expect(graph.total).toBe(120);
  expect(graph.columns[1]).toHaveLength(5);
  expect(graph.columns[1].find(n => n.kind === 'other')?.count).toBe(116);
  expect(graph.links.reduce((n, l) => n + l.count, 0)).toBe(120);
});

test('empty data has finite dimensions', () => {
  const graph = buildJourney([], 4);
  expect(graph.total).toBe(0);
  expect(graph.nodes).toEqual([]);
  expect(Number.isFinite(graph.height)).toBe(true);
});

test('Sankey uses slim nodes, a common volume scale and retains both branches', () => {
  const graph = buildJourney(
    [
      { step: 1, source: 'entry', target: 'paywall', count: 10 },
      { step: 2, source: 'paywall', target: 'community', count: 6 },
      { step: 2, source: 'paywall', target: 'pay', count: 4 },
      { step: 3, source: 'community', target: null, count: 6 },
      { step: 3, source: 'pay', target: null, count: 4 },
    ],
    3,
    16,
    true,
  );
  expect(graph.nodeWidth).toBe(8);
  expect(graph.height).toBeLessThan(620);
  expect(graph.columns[2]).toHaveLength(2);
  expect(graph.columns[2][0].height / graph.columns[2][1].height).toBeCloseTo(6 / 4);
  expect(graph.links.filter(l => l.source.page === 'paywall').map(l => l.count)).toEqual([6, 4]);
  expect(graph.links.every(l => !/NaN|Infinity/.test(l.path))).toBe(true);
  expect(new Set(graph.nodes.map(n => n.color)).size).toBe(1);
});

test('Sankey expands vertically for many simultaneous branches without clipping labels', () => {
  const graph = buildJourney(
    Array.from({ length: 16 }, (_, i) => [
      { step: 1, source: 'entry', target: String(i), count: 1 },
      { step: 2, source: String(i), target: null, count: 1 },
    ]).flat(),
    2,
    16,
    true,
  );
  expect(graph.nodes.every(n => n.y + n.height + 30 <= graph.height)).toBe(true);
});

test('Sankey hides synthetic exits while retaining real event counts and entrance totals', () => {
  const rows = [
    { step: 1, source: 'entry', target: 'paywall', count: 2 },
    { step: 1, source: 'entry', target: null, count: 1 },
    { step: 2, source: 'paywall', target: 'pay', count: 1 },
    { step: 2, source: 'paywall', target: null, count: 1 },
    { step: 3, source: 'pay', target: null, count: 1 },
  ];
  const graph = buildJourney(rows, 3, 16, true);
  expect(graph.total).toBe(3);
  expect(graph.nodes.map(n => [n.page, n.count])).toEqual([
    ['entry', 3],
    ['paywall', 2],
    ['pay', 1],
  ]);
  expect(graph.nodes.some(n => n.kind === 'exit')).toBe(false);
  expect(graph.links.map(l => l.count)).toEqual([2, 1]);
  expect(buildJourney(rows, 3).nodes.some(n => n.kind === 'exit')).toBe(true);
});

test('Sankey smoothly tapers one-to-one conversion envelopes between stage heights', () => {
  const graph = buildJourney(
    [
      { step: 1, source: 'entry', target: 'view', count: 2 },
      { step: 1, source: 'entry', target: null, count: 1 },
      { step: 2, source: 'view', target: 'pay', count: 1 },
      { step: 2, source: 'view', target: null, count: 1 },
      { step: 3, source: 'pay', target: null, count: 1 },
    ],
    3,
    16,
    true,
  );
  for (const link of graph.links) {
    const startY = Number(link.path.match(/^M[^,]+,([^ ]+)/)?.[1]);
    expect(startY).toBeCloseTo(link.source.y);
    const lowerTargetY = Number(link.path.match(/ L[^,]+,([^ ]+)/)?.[1]);
    expect(lowerTargetY).toBeCloseTo(link.target.y + link.target.height);
    expect(
      link.path.endsWith(
        `${link.source.x + graph.nodeWidth},${link.source.y + link.source.height} Z`,
      ),
    ).toBe(true);
  }
  expect(graph.nodes[0].height / graph.nodes[2].height).toBeCloseTo(3);
});

test('fixed stages connect skipped columns and preserve reached counts without duplicate nodes', () => {
  const graph = buildJourney(
    [
      { step: 1, source: '0', target: '1', count: 2 },
      { step: 1, source: '0', target: '3', count: 1 },
      { step: 2, source: '1', target: '3', count: 1 },
      { step: 2, source: '1', target: null, count: 1 },
      { step: 4, source: '3', target: null, count: 2 },
    ],
    5,
    16,
    true,
    true,
  );
  expect(graph.columns.map(c => c.map(n => [n.page, n.count]))).toEqual([
    [['0', 3]],
    [['1', 2]],
    [['2', 0]],
    [['3', 2]],
    [['4', 0]],
  ]);
  expect(graph.links.map(l => [l.source.step, l.target.step, l.count])).toEqual([
    [0, 1, 2],
    [0, 3, 1],
    [1, 3, 1],
  ]);
  expect(graph.links.every(l => !/NaN|Infinity/.test(l.path))).toBe(true);
  const skipLinks = graph.links.filter(link => link.target.step > link.source.step + 1);
  expect(skipLinks.every(link => (link.path.match(/C/g) ?? []).length === 4)).toBe(true);
  expect(graph.height).toBeGreaterThan(390);
});
