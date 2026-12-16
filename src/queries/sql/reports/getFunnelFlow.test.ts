import { execFileSync } from 'node:child_process';
import { beforeEach, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ backend: 'prisma' }));
vi.mock('@/lib/db', () => ({
  PRISMA: 'prisma',
  CLICKHOUSE: 'clickhouse',
  runQuery: (queries: Record<string, () => unknown>) => queries[state.backend](),
}));
vi.mock('@/lib/prisma', () => ({
  default: {
    rawQuery: vi.fn(),
    parseFilters: vi.fn(() => ({
      filterQuery: '',
      cohortQuery: '',
      joinSessionQuery: '',
      queryParams: {},
    })),
  },
}));
vi.mock('@/lib/clickhouse', () => ({
  default: {
    rawQuery: vi.fn(),
    parseFilters: vi.fn(() => ({ filterQuery: '', cohortQuery: '', queryParams: {} })),
  },
}));
const prisma = (await import('@/lib/prisma')).default;
const clickhouse = (await import('@/lib/clickhouse')).default;
const { getFunnelFlow } = await import('./getFunnelFlow');
const websiteId = 'f3380e0d-4292-412c-b63e-20e1b0f6f790';
const parameters = {
  startDate: new Date('2026-12-01'),
  endDate: new Date('2026-12-13'),
  window: null,
  steps: [
    { type: 'path', value: '/landing' },
    { type: 'event', value: 'paywall' },
    { type: 'event', value: 'community' },
    { type: 'event', value: 'pay' },
    { type: 'event', value: 'success' },
  ],
};
beforeEach(() => {
  vi.clearAllMocks();
  state.backend = 'prisma';
});

for (const backend of ['prisma', 'clickhouse']) {
  test(`${backend}: fixes columns to configured order and retains only forward progress`, async () => {
    state.backend = backend;
    const db = backend === 'prisma' ? prisma : clickhouse;
    vi.mocked(db.rawQuery).mockResolvedValue([
      { step: '2', source: '1', target: '3', count: '12' },
    ]);
    expect(await getFunnelFlow(websiteId, parameters, {})).toEqual([
      { step: 2, source: '1', target: '3', count: 12 },
    ]);
    const [sql, params] = vi.mocked(db.rawQuery).mock.calls[0];
    expect(sql).toContain('PARTITION BY session_id ORDER BY created_at, event_id');
    expect(sql).toContain('ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW');
    expect(sql).toContain('CAST(node AS INTEGER) + 1 AS position');
    expect(sql).toContain('entrances > 0');
    expect(sql).toContain(backend === 'prisma' ? 'CROSS JOIN LATERAL' : 'arrayFold');
    expect(sql).toContain('position <= 30');
    expect(params).toMatchObject({ websiteId, flow_step_2: 'community', flow_step_3: 'pay' });
  });
  test(`${backend}: preserves event property filters, wildcard matching and fractional windows`, async () => {
    state.backend = backend;
    const db = backend === 'prisma' ? prisma : clickhouse;
    vi.mocked(db.rawQuery).mockResolvedValue([]);
    await getFunnelFlow(
      websiteId,
      {
        ...parameters,
        window: 0.5,
        steps: [
          parameters.steps[0],
          {
            type: 'event',
            value: 'plan*',
            filters: [{ property: 'plan', operator: 'eq', value: "pro's" }],
          },
        ],
      },
      {},
    );
    const [sql, params] = vi.mocked(db.rawQuery).mock.calls[0];
    expect(sql).toContain(
      `SELECT ${backend === 'prisma' ? 'website_event_id' : 'event_id'} FROM event_data`,
    );
    expect(sql).toContain(backend === 'prisma' ? "INTERVAL '30 seconds'" : 'toIntervalSecond(30)');
    expect(sql).not.toContain("pro's");
    expect(params).toMatchObject({
      flow_step_1: 'plan%',
      flow_step_1_0_key: 'plan',
      flow_step_1_0_value: "pro's",
    });
  });
}

// Opt-in integration check: temporary tables shadow production tables in this connection only.
// No application rows are read or written. ROLLBACK removes the entire fixture.
test.skipIf(process.env.FUNNEL_FLOW_POSTGRES_TEST !== '1')(
  'Postgres: real branches, merges, premature events, gaps, repeats and isolated sessions',
  async () => {
    vi.mocked(prisma.rawQuery).mockImplementation(async (sql: string, params: any) => {
      const rendered = sql.replace(/\{\{([^}:]+)(?:::(\w+))?\}\}/g, (_, key, cast) => {
        const v = params[key] instanceof Date ? params[key].toISOString() : String(params[key]);
        return `'${v.replaceAll("'", "''")}'${cast ? `::${cast}` : ''}`;
      });
      const fixture = `BEGIN;
      CREATE TEMP TABLE website_event (website_id uuid, session_id text, event_id text, created_at timestamp, event_type int, url_path text, event_name text);
      CREATE TEMP TABLE event_data (website_id uuid, website_event_id text, created_at timestamp, data_key text, data_type int, string_value text);
      INSERT INTO website_event SELECT '${websiteId}', s, id, '2026-12-10'::timestamp + t * interval '1 minute', typ, path, event FROM (VALUES
      ('a','a0',0,2,NULL,'success'), ('a','a1',1,1,'/landing',NULL),
      ('a','a11',1.1,2,NULL,'success'), ('a','a12',1.2,2,NULL,'pay'),
      ('a','a2',2,2,NULL,'paywall'), ('a','a3',3,2,NULL,'paywall'),
      ('a','a4',4,2,NULL,'unselected'), ('a','a5',5,2,NULL,'pay'),
      ('a','a51',5.1,2,NULL,'paywall'), ('a','a52',5.2,2,NULL,'community'),
      ('a','a53',5.3,2,NULL,'pay'), ('a','a54',5.4,1,'/landing',NULL),
      ('a','a6',6,2,NULL,'success'), ('a','a7',7,2,NULL,'success'),
      ('b','b1',1,1,'/landing',NULL), ('b','b2',2,2,NULL,'paywall'), ('b','b3',3,2,NULL,'community'),
      ('c','c1',1,1,'/landing',NULL), ('c','c2',2,2,NULL,'paywall'), ('c','c3',3,2,NULL,'community'), ('c','c4',4,2,NULL,'pay'), ('c','c5',5,2,NULL,'success'),
      ('d','d1',1,1,'/landing',NULL),
      ('e','e1',1,1,'/landing',NULL), ('e','e2',4,2,NULL,'paywall'), ('e','e3',5,2,NULL,'success'),
      ('no-entry','n1',1,2,NULL,'pay'), ('no-entry','n2',2,2,NULL,'success')
      ) v(s,id,t,typ,path,event);
      COPY (SELECT row_to_json(r) FROM (${rendered}) r) TO STDOUT;
      ROLLBACK;`;
      const out = execFileSync(
        'docker',
        [
          'compose',
          'exec',
          '-T',
          'postgres',
          'psql',
          '-X',
          '-q',
          '-v',
          'ON_ERROR_STOP=1',
          '-U',
          'talivia',
          '-d',
          'talivia_oss',
        ],
        { input: fixture, encoding: 'utf8' },
      );
      return out
        .trim()
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line));
    });
    const rows = await getFunnelFlow(websiteId, parameters, {});
    expect(rows).toContainEqual({ step: 1, source: '0', target: '1', count: 4 });
    expect(rows).toContainEqual({ step: 1, source: '0', target: null, count: 1 });
    expect(rows).toContainEqual({ step: 2, source: '1', target: '2', count: 3 });
    expect(rows).toContainEqual({ step: 2, source: '1', target: null, count: 1 });
    expect(rows).toContainEqual({ step: 3, source: '2', target: '3', count: 2 });
    expect(rows).not.toContainEqual(expect.objectContaining({ step: 1, source: '4' }));
    expect(rows.every(r => r.target === null || Number(r.target) === r.step)).toBe(true);
    expect(rows).toContainEqual({ step: 4, source: '3', target: '4', count: 2 });
    expect(rows).toContainEqual({ step: 5, source: '4', target: null, count: 2 });
    expect(rows.every(row => row.step === Number(row.source) + 1)).toBe(true);
    expect(rows.every(row => row.target === null || Number(row.target) > Number(row.source))).toBe(
      true,
    );
    const strict = await getFunnelFlow(
      websiteId,
      {
        ...parameters,
        steps: parameters.steps.map((step, i) => (i === 3 ? { ...step, parallel: true } : step)),
      },
      {},
    );
    expect(strict).toContainEqual({ step: 2, source: '1', target: '3', count: 1 });
    expect(strict).toContainEqual({ step: 2, source: '1', target: '2', count: 2 });
    expect(strict).toContainEqual({ step: 2, source: '1', target: null, count: 1 });
    expect(strict).toContainEqual({ step: 3, source: '3', target: '4', count: 1 });
    expect(strict).toContainEqual({ step: 4, source: '4', target: null, count: 2 });
    expect(strict.some(row => row.source === '1' && row.target === '4')).toBe(false);
    const entranceOnly = await getFunnelFlow(
      websiteId,
      {
        ...parameters,
        steps: [
          parameters.steps[0],
          { type: 'event', value: 'missing' },
          parameters.steps[3],
          parameters.steps[4],
        ],
      },
      {},
    );
    expect(entranceOnly).toEqual([{ step: 1, source: '0', target: null, count: 5 }]);
    const bounded = await getFunnelFlow(websiteId, { ...parameters, window: 1 }, {});
    expect(bounded).toContainEqual({ step: 1, source: '0', target: null, count: 2 });
    expect(bounded).toContainEqual({ step: 3, source: '2', target: '3', count: 1 });
    expect(bounded).toContainEqual({ step: 2, source: '1', target: null, count: 1 });
  },
);
