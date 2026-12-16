import clickhouse from '@/lib/clickhouse';
import { FUNNEL_STEPS_MAX } from '@/lib/constants';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import { funnelStages } from '@/lib/funnel-stages';
import prisma from '@/lib/prisma';
import type { QueryFilters } from '@/lib/types';
import type { FunnelParameters } from './getFunnel';
import type { JourneyTransition } from './getJourney';

export const FUNNEL_FLOW_DEPTH = FUNNEL_STEPS_MAX;

/** One forward-only path per session; node indices are fixed configured stages. */
export async function getFunnelFlow(
  websiteId: string,
  parameters: FunnelParameters,
  filters: QueryFilters,
): Promise<JourneyTransition[]> {
  return runQuery({
    [PRISMA]: () => query(false, websiteId, parameters, filters),
    [CLICKHOUSE]: () => query(true, websiteId, parameters, filters),
  });
}

async function query(
  ch: boolean,
  websiteId: string,
  { startDate, endDate, window, steps }: FunnelParameters,
  filters: QueryFilters,
): Promise<JourneyTransition[]> {
  const db = ch ? clickhouse : prisma;
  const { filterQuery, cohortQuery, queryParams, ...parsed } = db.parseFilters({
    ...filters,
    websiteId,
    startDate,
    endDate,
  });
  const joinSessionQuery = 'joinSessionQuery' in parsed ? parsed.joinSessionQuery : '';
  const p = (name: string, type = 'String') =>
    ch ? `{${name}:${type}}` : `{{${name}${type === 'UUID' ? '::uuid' : ''}}}`;
  const params: Record<string, unknown> = { ...queryParams, websiteId, startDate, endDate };
  const conditions = steps.map((step, index) => {
    const name = `flow_step_${index}`;
    const wildcard = step.value.startsWith('*') || step.value.endsWith('*');
    params[name] = wildcard ? step.value.replace(/^\*|\*$/g, '%') : step.value;
    const clauses = [
      `website_event.event_type = ${step.type === 'path' ? 1 : 2}`,
      `website_event.${step.type === 'path' ? 'url_path' : 'event_name'} ${wildcard ? 'LIKE' : '='} ${p(name)}`,
    ];
    if (step.type === 'event') {
      for (const [fi, filter] of (step.filters ?? []).entries()) {
        const key = `${name}_${fi}_key`,
          value = `${name}_${fi}_value`;
        params[key] = filter.property;
        params[value] = ['c', 'dnc'].includes(filter.operator) ? `%${filter.value}%` : filter.value;
        const operator =
          { eq: '=', neq: '!=', c: ch ? 'LIKE' : 'ILIKE', dnc: ch ? 'NOT LIKE' : 'NOT ILIKE' }[
            filter.operator
          ] ?? '=';
        const normalized = ch
          ? "multiIf(data_type = 2, replaceAll(string_value, '.0000', ''), string_value)"
          : "CASE WHEN data_type = 2 THEN replace(string_value, '.0000', '') ELSE string_value END";
        clauses.push(`website_event.event_id IN (
          SELECT ${ch ? 'event_id' : 'website_event_id'} FROM event_data
          WHERE website_id = ${p('websiteId', 'UUID')}
            AND created_at BETWEEN ${p('startDate', 'DateTime64')} AND ${p('endDate', 'DateTime64')}
            AND data_key = ${p(key)} AND ${normalized} ${operator} ${p(value)}
        )`);
      }
    }
    return `(${clauses.join(' AND ')})`;
  });
  const frame = 'ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING';
  const order = `PARTITION BY session_id ORDER BY created_at, event_id ${frame}`;
  const lag = ch ? 'lagInFrame' : 'lag';
  const lead = ch ? 'leadInFrame' : 'lead';
  const gap =
    window == null
      ? '0'
      : ch
        ? `if(created_at > previous_at + toIntervalSecond(${Number(window) * 60}), 1, 0)`
        : `CASE WHEN created_at > previous_at + INTERVAL '${Number(window) * 60} seconds' THEN 1 ELSE 0 END`;
  const stages = funnelStages(steps);
  const grouped = steps.some(step => step.parallel);
  const position = grouped
    ? `CASE node ${stages.map((stage, i) => `WHEN '${i}' THEN ${stage + 1}`).join(' ')} ELSE 0 END`
    : 'CAST(node AS INTEGER) + 1';
  // Check the next event against the last attributed node, not the last raw
  // event. An early/out-of-order event neither creates a bypass nor blocks a
  // later valid continuation. Only generated indices are used in the SQL.
  const valid = (node: string, parentNode: string) =>
    steps
      .slice(1)
      .map((step, i) => {
        const parents = steps.flatMap((parent, j) =>
          stages[j] < stages[i + 1] &&
          (step.from ? step.from.includes(parent.value) : stages[j] === stages[i + 1] - 1)
            ? [`'${j}'`]
            : [],
        );
        return parents.length
          ? `(${node} = '${i + 1}' AND ${parentNode} IN (${parents.join(',')}))`
          : 'FALSE';
      })
      .join(' OR ') || 'FALSE';
  const attribution = ch
    ? `session_events AS (
    SELECT session_id, arrayMap(e -> e.3, arraySort(groupArray((created_at, event_id, assumeNotNull(node))))) AS nodes
    FROM bounded WHERE breaks = 0 GROUP BY session_id
  ), paths AS (
    SELECT session_id, arrayFold((path, next_node) -> if(
      ${valid('next_node', 'path[-1]')}, arrayPushBack(path, next_node), path
    ), arrayPopFront(nodes), ['0']) AS path FROM session_events
  ), attributed AS (
    SELECT session_id, ordinal, toNullable(path[ordinal]) AS node
    FROM paths ARRAY JOIN arrayEnumerate(path) AS ordinal
  )`
    : `session_events AS (
    SELECT session_id, array_agg(node ORDER BY created_at, event_id) AS nodes
    FROM bounded WHERE breaks = 0 GROUP BY session_id
  ), attributed AS (
    SELECT session_id, nodes, 1::bigint AS ordinal, '0'::text AS node FROM session_events
    UNION ALL
    SELECT a.session_id, a.nodes, a.ordinal + candidate.ordinality, candidate.node
    FROM attributed a
    CROSS JOIN LATERAL (
      SELECT node, ordinality
      FROM unnest(a.nodes[(a.ordinal + 1)::int:]) WITH ORDINALITY AS candidate(node, ordinality)
      WHERE ${valid('candidate.node', 'a.node')}
      ORDER BY ordinality LIMIT 1
    ) candidate
  )`;
  // Filters select entrance sessions; they must not erase later events on other pages.
  const rows = await db.rawQuery(
    `WITH ${ch ? '' : 'RECURSIVE '}entry_sessions AS (
    SELECT DISTINCT website_event.session_id
    FROM website_event ${cohortQuery} ${ch ? '' : joinSessionQuery}
    WHERE website_event.website_id = ${p('websiteId', 'UUID')}
      AND website_event.created_at BETWEEN ${p('startDate', 'DateTime64')} AND ${p('endDate', 'DateTime64')}
      AND ${conditions[0]} ${filterQuery}
  ), matched AS (
    SELECT session_id, event_id, created_at,
      CASE ${conditions.map((c, i) => `WHEN ${c} THEN '${i}'`).join(' ')} ELSE NULL END AS node
    FROM website_event
    WHERE website_event.website_id = ${p('websiteId', 'UUID')}
      AND website_event.created_at BETWEEN ${p('startDate', 'DateTime64')} AND ${p('endDate', 'DateTime64')}
      AND session_id IN (SELECT session_id FROM entry_sessions)
  ), selected AS (
    SELECT * FROM matched WHERE node IS NOT NULL
  ), anchored AS (
    SELECT *, sum(CASE WHEN node = '0' THEN 1 ELSE 0 END) OVER (PARTITION BY session_id ORDER BY created_at, event_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS entrances
    FROM selected
  ), after_entry AS (
    SELECT * FROM anchored WHERE entrances > 0
  ), previous AS (
    SELECT *, ${lag}(node, 1) OVER (${order}) AS previous_node,
      ${lag}(created_at, 1) OVER (${order}) AS previous_at
    FROM after_entry
  ), bounded AS (
    SELECT *, sum(CASE WHEN previous_node IS NULL THEN 0 ELSE ${gap} END) OVER (PARTITION BY session_id ORDER BY created_at, event_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS breaks FROM previous
  ), ${attribution}, transitions AS (
    SELECT ${position} AS position, node AS source,
      ${lead}(node, 1) OVER (PARTITION BY session_id ORDER BY ordinal ${frame}) AS target
    FROM attributed
  )
  SELECT position AS step, source, target, count(*) AS count FROM transitions
  WHERE position <= ${FUNNEL_FLOW_DEPTH}
  GROUP BY position, source, target ORDER BY position, count DESC, source, target`,
    params,
  );
  return rows.map(({ step, source, target, count }) => ({
    step: Number(step),
    source,
    target: target ?? null,
    count: Number(count),
  }));
}
