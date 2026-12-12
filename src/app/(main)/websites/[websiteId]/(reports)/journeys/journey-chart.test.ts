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
