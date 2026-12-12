import clickhouse from '@/lib/clickhouse';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import prisma from '@/lib/prisma';
import type { QueryFilters } from '@/lib/types';

export interface JourneyParameters {
  startDate: Date;
  endDate: Date;
  steps: number;
  startStep?: string;
  endStep?: string;
}

/** One counted transition per session and position, not a sampled list of full paths. */
export interface JourneyTransition {
  step: number;
  source: string;
  target: string | null;
  count: number;
}

export async function getJourney(
  ...args: [websiteId: string, parameters: JourneyParameters, filters: QueryFilters]
): Promise<JourneyTransition[]> {
  return runQuery({
    [PRISMA]: () => query(false, ...args),
    [CLICKHOUSE]: () => query(true, ...args),
  });
}

async function query(
  ch: boolean,
  websiteId: string,
  { startDate, endDate, steps, startStep, endStep }: JourneyParameters,
  filters: QueryFilters,
): Promise<JourneyTransition[]> {
  const db = ch ? clickhouse : prisma;
  // Journey is page-based even for old saved reports that requested mixed events.
  const options = { ...filters, eventType: 1, websiteId, startDate, endDate };
  const parsed = ch ? clickhouse.parseFilters(options) : prisma.parseFilters(options);
  const { filterQuery, cohortQuery, queryParams } = parsed;
  const joinSessionQuery = 'joinSessionQuery' in parsed ? parsed.joinSessionQuery : '';
  const param = (name: string, type = 'String') =>
    ch ? `{${name}:${type}}` : `{{${name}${type === 'UUID' ? '::uuid' : ''}}}`;
  const page = ch ? 'toNullable(url_path)' : 'url_path';
  const frame = 'ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING';
  const lag = ch ? 'lagInFrame' : 'lag';
  const lead = ch ? 'leadInFrame' : 'lead';
  const rows = await db.rawQuery(
    `WITH matching_sessions AS (
      SELECT DISTINCT website_event.session_id
      FROM website_event
      ${cohortQuery}
      ${ch ? '' : joinSessionQuery}
      WHERE website_event.website_id = ${param('websiteId', 'UUID')}
        AND website_event.created_at BETWEEN ${param('startDate', 'DateTime64')} AND ${param('endDate', 'DateTime64')}
        AND website_event.event_type = 1
        ${filterQuery}
    ), ordered AS (
      SELECT website_event.session_id, website_event.event_id, website_event.created_at,
        ${page} AS page,
        ${lag}(${page}, 1) OVER (
          PARTITION BY website_event.session_id ORDER BY website_event.created_at, website_event.event_id ${frame}
        ) AS previous_page
      FROM website_event
      WHERE website_event.website_id = ${param('websiteId', 'UUID')}
        AND website_event.created_at BETWEEN ${param('startDate', 'DateTime64')} AND ${param('endDate', 'DateTime64')}
        AND website_event.event_type = 1
        AND website_event.session_id IN (SELECT session_id FROM matching_sessions)
    ), numbered AS (
      SELECT session_id, page,
        row_number() OVER (PARTITION BY session_id ORDER BY created_at, event_id) AS position
      FROM ordered WHERE previous_page IS NULL OR page <> previous_page
    ), transitions AS (
      SELECT session_id, page, position,
        ${lead}(page, 1) OVER (PARTITION BY session_id ORDER BY position ${frame}) AS next_page,
        max(CASE WHEN position = 1 ${startStep ? `AND page = ${param('startStep')}` : ''} THEN 1 ELSE 0 END)
          OVER (PARTITION BY session_id) AS matches_entry,
        max(CASE WHEN ${endStep ? `page = ${param('endStep')}` : '1 = 1'} THEN 1 ELSE 0 END)
          OVER (PARTITION BY session_id) AS matches_page
      FROM numbered
    )
    SELECT position AS step, page AS source, next_page AS target, count(*) AS count
    FROM transitions
    WHERE position <= ${param('steps', 'UInt8')} AND matches_entry = 1 AND matches_page = 1
    GROUP BY position, page, next_page
    ORDER BY position, count DESC, page, next_page`,
    {
      ...queryParams,
      websiteId,
      startDate,
      endDate,
      steps,
      ...(startStep ? { startStep } : {}),
      ...(endStep ? { endStep } : {}),
    },
  );
  return rows.map(({ step, source, target, count }) => ({
    step: Number(step),
    source,
    target: target ?? null,
    count: Number(count),
  }));
}
