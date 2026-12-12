import clickhouse from '@/lib/clickhouse';
import { FUNNEL_STEPS_MAX } from '@/lib/constants';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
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
  // Filters select entrance sessions; they must not erase later events on other pages.
  const rows = await db.rawQuery(
    `WITH entry_sessions AS (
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
  ), progress AS (
    SELECT *, coalesce(max(CAST(node AS INTEGER) + 1) OVER (
      PARTITION BY session_id ORDER BY created_at, event_id
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    ), 0) AS previous_max
    FROM bounded WHERE breaks = 0
  ), forward_steps AS (
    SELECT * FROM progress WHERE CAST(node AS INTEGER) + 1 > previous_max
  ), transitions AS (
    SELECT CAST(node AS INTEGER) + 1 AS position, node AS source,
      ${lead}(node, 1) OVER (${order}) AS target
    FROM forward_steps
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
