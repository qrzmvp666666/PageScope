import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  default: {
    client: {
      session: { findFirst: vi.fn() },
      visitor: { findFirst: vi.fn() },
    },
    rawQuery: vi.fn(),
    getDateSQL: vi.fn(() => 'activity_event.created_at'),
    getTimestampDiffSQL: vi.fn(() => '0'),
  },
}));
vi.mock('@/lib/clickhouse', () => ({ default: {} }));
vi.mock('@/lib/db', () => ({
  PRISMA: 'prisma',
  CLICKHOUSE: 'clickhouse',
  runQuery: (queries: { prisma: () => unknown }) => queries.prisma(),
}));
vi.mock('./sessionPayments', () => ({ getSessionPaymentSummary: vi.fn() }));

const prisma = (await import('@/lib/prisma')).default;
const { getSessionPaymentSummary } = await import('./sessionPayments');
const { getWebsiteSession } = await import('./getWebsiteSession');

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.getDateSQL).mockReturnValue('activity_event.created_at');
  vi.mocked(prisma.getTimestampDiffSQL).mockReturnValue('0');
  vi.mocked(prisma.rawQuery).mockResolvedValue([
    { id: 'session-1', visitorId: 'visitor-1', source: 'Direct', views: 2 },
  ]);
  vi.mocked(getSessionPaymentSummary).mockResolvedValue({ paymentCount: 0 } as any);
});

for (const requestedType of ['session', 'visitor']) {
  test(`loads ${requestedType} details using only supported visitor attribution fields`, async () => {
    vi.mocked(prisma.client.session.findFirst).mockResolvedValue(
      requestedType === 'session' ? ({ id: 'session-1', visitorId: 'visitor-1' } as any) : null,
    );
    const visitor = {
      id: 'visitor-1',
      firstSessionId: 'session-1',
      lastSessionId: 'session-1',
      firstSource: 'newsletter',
      firstMedium: 'email',
      firstCampaign: 'launch',
      firstLandingPath: '/welcome',
    };
    vi.mocked(prisma.client.visitor.findFirst).mockImplementation(async args => {
      const select = args?.select || {};
      expect(select).not.toHaveProperty('firstContent');
      expect(select).not.toHaveProperty('firstTerm');
      return visitor as any;
    });

    const result = await getWebsiteSession('website-1', `${requestedType}-1`);

    expect(result).toMatchObject({
      visitorId: 'visitor-1',
      selectedSessionId: 'session-1',
      acquisitionSource: 'newsletter',
      firstTouchMedium: 'email',
      firstTouchCampaign: 'launch',
      firstLandingPath: '/welcome',
      views: 2,
      paymentCount: 0,
    });
    expect(getSessionPaymentSummary).toHaveBeenCalledWith('website-1', 'session-1', 'visitor-1');
  });
}
