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
    getAddIntervalQuery: vi.fn(() => "interval '60 minutes'"),
    parseFilters: vi.fn(() => ({
      filterQuery: '',
      joinSessionQuery: '',
      cohortQuery: '',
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
const { getJourney } = await import('./getJourney');

beforeEach(() => {
  vi.clearAllMocks();
});

for (const backend of ['prisma', 'clickhouse']) {
  test(`${backend} aggregates all transitions and collapses repeats before numbering`, async () => {
    state.backend = backend;
    const db = backend === 'prisma' ? prisma : clickhouse;
    vi.mocked(db.rawQuery).mockResolvedValue([
      { step: '1', source: '/', target: null, count: '12' },
    ]);
    const result = await getJourney(
      'website-1',
      {
        startDate: new Date('2026-12-01'),
        endDate: new Date('2026-12-12'),
        steps: 4,
        startStep: '/',
        endStep: '/paid',
      },
      {},
    );
    const [sql, params] = vi.mocked(db.rawQuery).mock.calls[0];
    expect(sql).not.toMatch(/limit 100/i);
    expect(sql).toContain('previous_page IS NULL OR page <> previous_page');
    expect(sql).toContain(
      'AND website_event.session_id IN (SELECT session_id FROM matching_sessions)',
    );
    expect(sql).toContain('website_event.event_type = 1');
    expect(sql).toContain('website_event.created_at, website_event.event_id');
    expect(sql).toContain('matches_entry = 1 AND matches_page = 1');
    expect(params).toMatchObject({ steps: 4, startStep: '/', endStep: '/paid' });
    expect(result).toEqual([{ step: 1, source: '/', target: null, count: 12 }]);
  });
}
