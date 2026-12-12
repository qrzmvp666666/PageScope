'use client';
import { useMemo, useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useEscapeKey } from '@/components/hooks';
import { useResultQuery } from '@/components/hooks/queries/useResultQuery';
import type { JourneyTransition } from '@/queries/sql/reports/getJourney';
import styles from './Journey.module.css';
import { buildJourney, type PathNode, pageLabel } from './journey-chart';

export interface JourneyProps {
  websiteId: string;
  startDate: Date;
  endDate: Date;
  steps: number;
  startStep?: string;
  endStep?: string;
  view?: string;
  pageLimit?: number;
}
const number = (n: number) => n.toLocaleString();
const percent = (n: number, total: number) => `${total ? ((100 * n) / total).toFixed(1) : '0.0'}%`;

export function Journey({
  websiteId,
  startDate,
  endDate,
  steps,
  startStep,
  endStep,
  pageLimit = 6,
}: JourneyProps) {
  const { data, error, isLoading } = useResultQuery<JourneyTransition[]>('journey', {
    websiteId,
    startDate,
    endDate,
    steps,
    startStep,
    endStep,
    eventType: 1,
  });
  const graph = useMemo(() => buildJourney(data || [], steps, pageLimit), [data, steps, pageLimit]);
  const [selection, setSelection] = useState<{ data: JourneyTransition[]; id: string } | null>(
    null,
  );
  const [hover, setHover] = useState<string | null>(null);
  const selected = selection?.data === data ? graph.nodes.find(n => n.id === selection.id) : null;
  const otherPages = new Map<string, number>();
  if (selected?.kind === 'other') {
    const shown = new Set(
      graph.columns[selected.step].filter(n => n.kind === 'page').map(n => n.page),
    );
    for (const row of data || []) {
      if (row.step === selected.step + 1 && !shown.has(row.source)) {
        otherPages.set(row.source, (otherPages.get(row.source) || 0) + row.count);
      }
    }
  }
  const focused = graph.nodes.find(n => n.id === hover) || selected;
  useEscapeKey(() => setSelection(null));
  const connected = new Set([focused?.id]);
  graph.links.forEach(link => {
    if (link.source.id === focused?.id || link.target.id === focused?.id) {
      connected.add(link.source.id);
      connected.add(link.target.id);
    }
  });
  const select = (node: PathNode) =>
    setSelection(selected?.id === node.id ? null : { data, id: node.id });
  return (
    <LoadingPanel data={data} error={error} isLoading={isLoading}>
      <div className={styles.container}>
        <div className={styles.summary}>
          <div>
            <strong>{number(graph.total)}</strong> sessions <span>· Page journeys</span>
          </div>
          {selected ? (
            <button type="button" onClick={() => setSelection(null)}>
              Clear selection ×
            </button>
          ) : (
            <span>Click a page to inspect its incoming and outgoing traffic</span>
          )}
        </div>
        <div className={styles.scroll}>
          <svg
            width={graph.width}
            height={graph.height}
            role="group"
            aria-label="Page journey flow diagram"
          >
            {graph.columns.map((column, i) => (
              <g key={i}>
                <text x={24 + i * 310} y={20} className={styles.columnTitle}>
                  {i === 0 ? 'Entry page' : `Step ${i + 1}`}
                </text>
                <text x={24 + i * 310} y={39} className={styles.columnCount}>
                  {number(
                    column.filter(n => n.kind !== 'exit').reduce((sum, n) => sum + n.count, 0),
                  )}{' '}
                  sessions
                </text>
              </g>
            ))}
            {graph.links.map(link => (
              <path
                key={`${link.source.id}-${link.target.id}`}
                d={link.path}
                fill={link.source.color}
                className={styles.ribbon}
                opacity={
                  !focused || link.source.id === focused.id || link.target.id === focused.id
                    ? 0.36
                    : 0.045
                }
              >
                <title>
                  {pageLabel(link.source)} → {pageLabel(link.target)}: {number(link.count)} sessions
                  · {percent(link.count, link.source.count)} of source
                </title>
              </path>
            ))}
            {graph.nodes.map(node => (
              <g
                key={node.id}
                role="button"
                tabIndex={0}
                aria-pressed={selected?.id === node.id}
                aria-label={`${pageLabel(node)}, step ${node.step + 1}, ${number(node.count)} sessions`}
                className={styles.node}
                opacity={!focused || connected.has(node.id) ? 1 : 0.3}
                onClick={() => select(node)}
                onMouseEnter={() => setHover(node.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(node.id)}
                onBlur={() => setHover(null)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    select(node);
                  }
                }}
              >
                <title>
                  {pageLabel(node)}: {number(node.count)} sessions ·{' '}
                  {percent(node.count, graph.total)} of entry sessions
                </title>
                <rect
                  x={node.x}
                  y={node.y}
                  width={154}
                  height={Math.max(node.height, 1)}
                  fill={node.color}
                  fillOpacity={0.12}
                  stroke={node.color}
                  strokeWidth={selected?.id === node.id ? 2.5 : 1}
                  rx={3}
                />
                <rect
                  x={node.x}
                  y={node.y}
                  width={4}
                  height={Math.max(node.height, 1)}
                  fill={node.color}
                  rx={2}
                />
                <text
                  x={node.x + 10}
                  y={node.y + (node.height > 48 ? node.height / 2 - 3 : node.height + 15)}
                  className={styles.label}
                >
                  {pageLabel(node).length > 21
                    ? `${pageLabel(node).slice(0, 20)}…`
                    : pageLabel(node)}
                </text>
                <text
                  x={node.x + 10}
                  y={node.y + (node.height > 48 ? node.height / 2 + 15 : node.height + 30)}
                  className={styles.count}
                >
                  {number(node.count)} · {percent(node.count, graph.total)}
                </text>
              </g>
            ))}
          </svg>
        </div>
        {selected && (
          <div className={styles.inspector}>
            <strong>{pageLabel(selected)}</strong>
            <span>
              Step {selected.step + 1} · {number(selected.count)} sessions ·{' '}
              {percent(selected.count, graph.total)} of entries
            </span>
            {selected.kind === 'other' && (
              <div className={styles.otherPages}>
                <b>Pages in this group</b>
                {[...otherPages]
                  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                  .map(([page, count]) => (
                    <div className={styles.detailRow} key={page}>
                      <span>{page}</span>
                      <span>{number(count)} sessions</span>
                    </div>
                  ))}
              </div>
            )}
            <div className={styles.inspectorColumns}>
              {(['incoming', 'outgoing'] as const).map(direction => {
                const links = graph.links
                  .filter(
                    l => (direction === 'incoming' ? l.target.id : l.source.id) === selected.id,
                  )
                  .sort((a, b) => b.count - a.count);
                return (
                  <div key={direction}>
                    <b>{direction === 'incoming' ? 'Previous pages' : 'Next pages'}</b>
                    {links.length ? (
                      links.map(l => (
                        <div className={styles.detailRow} key={`${l.source.id}-${l.target.id}`}>
                          <span>{pageLabel(direction === 'incoming' ? l.source : l.target)}</span>
                          <span>
                            {number(l.count)} · {percent(l.count, selected.count)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p>
                        {direction === 'incoming'
                          ? 'First observed page in the selected period.'
                          : selected.kind === 'exit'
                            ? 'No further pageview observed in this period.'
                            : 'End of displayed steps. Increase steps to explore further.'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <p className={styles.note}>
          All matching sessions are counted, not just the most common paths. Consecutive views of
          the same page are merged. Other pages retain the remaining traffic. Exit means no next
          pageview was observed within the selected period, not a confirmed browser close.
        </p>
      </div>
    </LoadingPanel>
  );
}
