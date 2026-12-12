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
const { getFunnel } = await import('./getFunnel');

beforeEach(() => {
  vi.clearAllMocks();
});

for (const backend of ['prisma', 'clickhouse']) {
  test(`${backend} generates and formats all 16 steps, including the last step filters`, async () => {
    state.backend = backend;
    const rawQuery = backend === 'prisma' ? prisma.rawQuery : clickhouse.rawQuery;
    vi.mocked(rawQuery).mockResolvedValue(
      Array.from({ length: 16 }, (_, i) => ({ level: i + 1, count: String(100 - i) })),
    );
    const steps = Array.from({ length: 16 }, (_, i) => ({
      type: i % 2 ? 'event' : 'path',
      value: i % 2 ? `event_${i}` : `/step-${i}`,
      ...(i === 15 ? { filters: [{ property: 'plan', operator: 'eq', value: 'pro' }] } : {}),
    }));
    const result = await getFunnel(
      'website-1',
      {
        startDate: new Date('2026-12-01'),
        endDate: new Date('2026-12-12'),
        window: 60,
        steps,
      },
      {},
    );
    const [sql, params] = vi.mocked(rawQuery).mock.calls[0];
    expect(sql).toMatch(/level16 AS/);
    expect(sql).toContain('from level15');
    expect(sql).toContain('16 as level');
    expect(params).toMatchObject({ f_15_0_k: 'plan', f_15_0_v: 'pro' });
    expect(params[backend === 'prisma' ? '15' : 'param15']).toBe('event_15');
    expect(result).toHaveLength(16);
    expect(result[15]).toMatchObject({
      ...steps[15],
      visitors: 85,
      previous: 86,
      dropped: 1,
      remaining: 0.85,
    });
  });
}

for (const backend of ['prisma', 'clickhouse']) {
  test.each([
    undefined,
    null,
    60,
    0.5,
  ])(`${backend} preserves ordering and date bounds with window %s`, async window => {
    state.backend = backend;
    const rawQuery = backend === 'prisma' ? prisma.rawQuery : clickhouse.rawQuery;
    vi.mocked(rawQuery).mockResolvedValue([{ count: 10 }, { count: 3 }]);
    const steps = [
      { type: 'path', value: '/' },
      {
        type: 'event',
        value: 'paid',
        filters: [{ property: 'plan', operator: 'eq', value: 'pro' }],
      },
    ];
    const result = await getFunnel(
      'website-1',
      { startDate: new Date('2026-12-01'), endDate: new Date('2026-12-12'), window, steps },
      {},
    );
    const [sql, params] = vi.mocked(rawQuery).mock.calls[0];
    expect(sql).toContain(
      backend === 'prisma' ? 'we.created_at >= l.created_at' : 'y.created_at >= x.created_at',
    );
    expect(sql).toContain(
      backend === 'prisma'
        ? 'we.created_at <= {{endDate}}'
        : 'created_at between {startDate:DateTime64} and {endDate:DateTime64}',
    );
    expect(params).toMatchObject({ f_1_0_k: 'plan', f_1_0_v: 'pro' });
    expect(result.map(step => step.visitors)).toEqual([10, 3]);
    if (window == null) {
      expect(sql).not.toMatch(/interval|undefined|null/i);
      expect(prisma.getAddIntervalQuery).not.toHaveBeenCalled();
    } else if (backend === 'prisma') {
      expect(prisma.getAddIntervalQuery).toHaveBeenCalledWith('l.created_at ', `${window} minute`);
    } else {
      expect(sql).toContain(`y.created_at <= x.created_at + interval ${window} minute`);
    }
  });
}
