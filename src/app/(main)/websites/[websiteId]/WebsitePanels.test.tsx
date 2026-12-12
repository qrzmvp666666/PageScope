import { expect, test, vi } from 'vitest';
import { render, screen, within } from '@/test/render';
import { WebsitePanels } from './WebsitePanels';

vi.mock('@/components/hooks/queries/useWebsiteEventsSeriesQuery', () => ({
  useWebsiteEventsSeriesQuery: () => ({ data: [], isLoading: false }),
}));
vi.mock('@/components/hooks/queries/useWebsiteSessionsQuery', () => ({
  useWebsiteSessionsQuery: () => ({ data: { data: [] }, isLoading: false }),
}));
vi.mock('@/components/hooks/queries/useWebsiteStatsQuery', () => ({
  useWebsiteStatsQuery: () => ({ data: { latestPayments: [] }, isLoading: false }),
}));
vi.mock('@/components/metrics/DualMetricTable', () => ({ DualMetricTable: () => null }));
vi.mock('./sessions/SessionDetails', () => ({ SessionLink: () => null }));
vi.mock('./sessions/SessionMeta', () => ({ SessionMeta: () => null }));
vi.mock('./WebsitePaymentsList', () => ({ WebsitePaymentsList: () => <div>Payments list</div> }));
vi.mock('./(reports)/funnels/FunnelsPage', () => ({
  FunnelsPage: ({ websiteId, embedded }: { websiteId: string; embedded?: boolean }) => (
    <div>
      Always visible funnels for {websiteId}: {String(embedded)}
    </div>
  ),
}));
vi.mock('./(reports)/journeys/JourneysPage', () => ({
  JourneysPage: () => <div>Journey report</div>,
}));

test('renders funnels once below the activity panel, independent of its selected tab', async () => {
  const onOpenAnalytics = vi.fn();
  const { user } = render(
    <WebsitePanels
      websiteId="website-1"
      onOpenAnalytics={onOpenAnalytics}
      onOpenBreakdown={vi.fn()}
    />,
  );
  const funnels = screen.getByRole('region', { name: 'Funnels' });
  expect(
    within(funnels).getByText('Always visible funnels for website-1: true'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Funnels' })).not.toBeInTheDocument();
  const visitors = screen.getByRole('tab', { name: 'Visitors', exact: true });
  expect(visitors).toHaveAttribute('aria-selected', 'true');
  expect(visitors.compareDocumentPosition(funnels) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  await user.click(screen.getByRole('tab', { name: 'Events', exact: true }));
  expect(funnels).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'Journey', exact: true }));
  expect(screen.getByText('Journey report')).toBeInTheDocument();
  expect(funnels).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'Payments', exact: true }));
  expect(screen.getByText('Payments list')).toBeInTheDocument();
  expect(screen.getAllByRole('region', { name: 'Funnels' })).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'View all payments' }));
  expect(onOpenAnalytics).toHaveBeenCalledWith('payments');
});
