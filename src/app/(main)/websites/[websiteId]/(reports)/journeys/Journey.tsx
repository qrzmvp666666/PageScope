'use client';
import { useMemo, useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useEscapeKey } from '@/components/hooks';
import { useResultQuery } from '@/components/hooks/queries/useResultQuery';
import type { JourneyTransition } from '@/queries/sql/reports/getJourney';
import { FlowViewport } from './FlowViewport';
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
  return (
    <LoadingPanel data={data} error={error} isLoading={isLoading}>
      <JourneyGraph data={data ?? []} steps={steps} pageLimit={pageLimit} />
    </LoadingPanel>
  );
}

/** Shared flow renderer; event flows supply their own vocabulary and node names. */
export function JourneyGraph({
  data,
  steps,
  pageLimit = 6,
  eventLabels,
  fixedSteps = false,
  stages,
}: {
  data: JourneyTransition[];
  steps: number;
  pageLimit?: number;
  eventLabels?: Record<string, string>;
  fixedSteps?: boolean;
  stages?: number[];
}) {
  const events = !!eventLabels;
  const label = (node: PathNode) =>
    events
      ? node.kind === 'exit'
        ? 'No next selected event'
        : node.kind === 'other'
          ? 'Other events'
          : (eventLabels[node.page] ?? node.page)
      : pageLabel(node);
  const graph = useMemo(
    () => buildJourney(data || [], steps, pageLimit, events, fixedSteps, stages),
    [data, steps, pageLimit, events, fixedSteps, stages],
  );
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
    <div className={styles.container}>
      {(!events || selected) && (
        <div className={styles.summary}>
          {!events && (
            <div>
              <strong>{number(graph.total)}</strong> sessions <span>· Page journeys</span>
            </div>
          )}
          {selected ? (
            <button type="button" onClick={() => setSelection(null)}>
              Clear selection ×
            </button>
          ) : (
            <span>Click a page to inspect its incoming and outgoing traffic</span>
          )}
        </div>
      )}
      <FlowViewport width={graph.width} enabled={events}>
        <div className={events ? styles.sankeyCanvas : styles.scroll}>
          <svg
            width={graph.width}
            height={graph.height}
            role="group"
            aria-label={events ? 'Funnel event flow diagram' : 'Page journey flow diagram'}
          >
            {graph.columns.map((column, i) => (
              <g key={i}>
                <text x={24 + i * graph.columnWidth} y={20} className={styles.columnTitle}>
                  {i === 0 ? (events ? 'Entrance' : 'Entry page') : `Step ${i + 1}`}
                </text>
                <text x={24 + i * graph.columnWidth} y={39} className={styles.columnCount}>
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
                    ? events
                      ? 0.18
                      : 0.36
                    : 0.025
                }
              >
                <title>
                  {label(link.source)} → {label(link.target)}: {number(link.count)} sessions ·{' '}
                  {percent(link.count, link.source.count)} of source
                </title>
              </path>
            ))}
            {graph.nodes.map(node => (
              <g
                key={node.id}
                role="button"
                tabIndex={0}
                aria-pressed={selected?.id === node.id}
                aria-label={`${label(node)}, step ${node.step + 1}, ${number(node.count)} sessions`}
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
                  {label(node)}: {number(node.count)} sessions · {percent(node.count, graph.total)}{' '}
                  of entry sessions
                </title>
                <rect
                  x={node.x}
                  y={node.y}
                  width={graph.nodeWidth}
                  height={Math.max(node.height, 1)}
                  fill={node.color}
                  fillOpacity={events ? 1 : 0.12}
                  stroke={node.color}
                  strokeWidth={selected?.id === node.id ? 2.5 : 1}
                  rx={3}
                />
                {!events && (
                  <rect
                    x={node.x}
                    y={node.y}
                    width={4}
                    height={Math.max(node.height, 1)}
                    fill={node.color}
                    rx={2}
                  />
                )}
                {events && (
                  <rect
                    x={node.x - 4}
                    y={node.y}
                    width={190}
                    height={Math.max(node.height, 36)}
                    fill="transparent"
                  />
                )}
                <text
                  x={node.x + (events ? 18 : 10)}
                  y={node.y + (node.height > 48 ? node.height / 2 - 3 : node.height + 15)}
                  className={events ? styles.sankeyLabel : styles.label}
                >
                  {label(node).length > 21 ? `${label(node).slice(0, 20)}…` : label(node)}
                </text>
                <text
                  x={node.x + (events ? 18 : 10)}
                  y={node.y + (node.height > 48 ? node.height / 2 + 15 : node.height + 30)}
                  className={events ? styles.sankeyCount : styles.count}
                >
                  {number(node.count)} · {percent(node.count, graph.total)}
                </text>
              </g>
            ))}
          </svg>
        </div>
        {events && (
          <div className={styles.metricsCanvas}>
            <table className={styles.metrics} aria-label="Sankey stage metrics">
              <thead>
                <tr>
                  <th scope="col">{fixedSteps ? 'Configured step' : 'Observed stage'}</th>
                  {graph.columns.map((column, i) => (
                    <th scope="col" key={i}>
                      {i === 0 ? 'Entrance' : `Step ${i + 1}`}
                      <span>{column.filter(n => n.kind !== 'exit').length} selected event(s)</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Reached · sessions</th>
                  {graph.columns.map((column, i) => (
                    <td key={i}>
                      {number(
                        column.filter(n => n.kind !== 'exit').reduce((sum, n) => sum + n.count, 0),
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">% of entrance</th>
                  {graph.columns.map((column, i) => (
                    <td key={i}>
                      {percent(
                        column.filter(n => n.kind !== 'exit').reduce((sum, n) => sum + n.count, 0),
                        graph.total,
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">
                    {fixedSteps ? '% directly from previous step' : '% from previous stage'}
                  </th>
                  {graph.columns.map((column, i) => (
                    <td key={i}>
                      {i === 0
                        ? '—'
                        : percent(
                            fixedSteps
                              ? graph.links
                                  .filter(
                                    link => link.source.step === i - 1 && link.target.step === i,
                                  )
                                  .reduce((sum, link) => sum + link.count, 0)
                              : column
                                  .filter(n => n.kind !== 'exit')
                                  .reduce((sum, n) => sum + n.count, 0),
                            graph.columns[i - 1]
                              .filter(n => n.kind !== 'exit')
                              .reduce((sum, n) => sum + n.count, 0),
                          )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </FlowViewport>
      {selected && (
        <div className={styles.inspector}>
          <strong>{label(selected)}</strong>
          <span>
            Step {selected.step + 1} · {number(selected.count)} sessions ·{' '}
            {percent(selected.count, graph.total)} of entries
          </span>
          {selected.kind === 'other' && (
            <div className={styles.otherPages}>
              <b>{events ? 'Events in this group' : 'Pages in this group'}</b>
              {[...otherPages]
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .map(([page, count]) => (
                  <div className={styles.detailRow} key={page}>
                    <span>{eventLabels?.[page] ?? page}</span>
                    <span>{number(count)} sessions</span>
                  </div>
                ))}
            </div>
          )}
          <div className={styles.inspectorColumns}>
            {(['incoming', 'outgoing'] as const).map(direction => {
              const links = graph.links
                .filter(l => (direction === 'incoming' ? l.target.id : l.source.id) === selected.id)
                .sort((a, b) => b.count - a.count);
              return (
                <div key={direction}>
                  <b>
                    {direction === 'incoming'
                      ? events
                        ? 'Previous events'
                        : 'Previous pages'
                      : events
                        ? 'Next events'
                        : 'Next pages'}
                  </b>
                  {links.length ? (
                    links.map(l => (
                      <div className={styles.detailRow} key={`${l.source.id}-${l.target.id}`}>
                        <span>{label(direction === 'incoming' ? l.source : l.target)}</span>
                        <span>
                          {number(l.count)} · {percent(l.count, selected.count)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p>
                      {direction === 'incoming'
                        ? events
                          ? 'Entrance of the observed path.'
                          : 'First observed page in the selected period.'
                        : selected.kind === 'exit'
                          ? events
                            ? 'No next selected event within the date range or time window; not a confirmed exit.'
                            : 'No further pageview observed in this period.'
                          : events
                            ? 'End of displayed steps (up to 24). This is not necessarily the end of the session.'
                            : 'End of displayed steps. Increase steps to explore further.'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {!events && (
        <p className={styles.note}>
          All matching sessions are counted, not just the most common paths. Consecutive views of
          the same page are merged. Other pages retain the remaining traffic. Exit means no next
          pageview was observed within the selected period, not a confirmed browser close.
        </p>
      )}
    </div>
  );
}
