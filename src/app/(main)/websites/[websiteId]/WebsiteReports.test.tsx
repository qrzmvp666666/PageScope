import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/render';
import { FunnelsPage } from './(reports)/funnels/FunnelsPage';
import { JourneysPage } from './(reports)/journeys/JourneysPage';

const state = vi.hoisted(() => ({
  reports: [] as any[],
  error: null as Error | null,
  loading: false,
  pathname: '/app/website-1',
}));
vi.mock('@/components/hooks', () => ({
  useDateRange: () => ({
    dateRange: { startDate: new Date('2026-12-01'), endDate: new Date('2026-12-12') },
  }),
  useNavigation: () => ({ pathname: state.pathname }),
  useMessages: () => ({
    t: (label: string) => label,
    messages: { error: 'Something went wrong.' },
    labels: {
      all: 'All',
      views: 'Views',
      events: 'Events',
      steps: 'Steps',
      startStep: 'Start step',
      endStep: 'End step',
    },
  }),
}));
vi.mock('@/components/hooks/queries/useReportsQuery', () => ({
  useReportsQuery: () => ({
    data: state.error || state.loading ? undefined : { data: state.reports },
    isLoading: state.loading,
    error: state.error,
  }),
}));
vi.mock('./WebsiteControls', () => ({ WebsiteControls: () => <div>Global controls</div> }));
vi.mock('./(reports)/funnels/FunnelAddButton', () => ({
  FunnelAddButton: ({ websiteId }: any) => (
    <button type="button">Create funnel for {websiteId}</button>
  ),
}));
vi.mock('./(reports)/funnels/Funnel', () => ({
  Funnel: ({ name, parameters }: any) => (
    <div>
      {name}: {parameters.steps.length} steps
    </div>
  ),
}));
vi.mock('./(reports)/journeys/Journey', () => ({
  Journey: ({ view, steps, startStep, endStep }: any) => (
    <div data-test="journey">
      {view}|{steps}|{startStep}|{endStep}
    </div>
  ),
}));

beforeEach(() => {
  state.reports = [];
  state.error = null;
  state.loading = false;
  state.pathname = '/app/website-1';
});

test('embedded empty funnel offers creation before any events exist, without duplicate controls', () => {
  render(<FunnelsPage websiteId="website-1" embedded />);
  expect(screen.getByRole('button', { name: 'Create funnel for website-1' })).toBeInTheDocument();
  expect(screen.getByText('No funnels yet.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Funnels' })).toBeInTheDocument();
  expect(screen.getByText(/No prior events are required/)).toBeInTheDocument();
  expect(screen.queryByText('Global controls')).not.toBeInTheDocument();
});

test('embedded saved funnel displays all sixteen steps', () => {
  state.reports = [
    {
      id: 'report-1',
      websiteId: 'website-1',
      name: 'Signup',
      type: 'funnel',
      parameters: { steps: Array.from({ length: 16 }, () => ({ type: 'path', value: '/' })) },
    },
  ];
  render(<FunnelsPage websiteId="website-1" embedded />);
  expect(screen.getByText('Signup: 16 steps')).toBeInTheDocument();
  expect(screen.queryByText('No funnels yet.')).not.toBeInTheDocument();
});

test('standalone share page keeps controls and hides funnel creation', () => {
  state.pathname = '/share/test/funnels';
  render(<FunnelsPage websiteId="website-1" />);
  expect(screen.getByText('Global controls')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Create funnel/ })).not.toBeInTheDocument();
});

test('funnel load errors are not mistaken for an empty list', () => {
  state.error = new Error('failed');
  render(<FunnelsPage websiteId="website-1" embedded />);
  expect(screen.queryByText('No funnels yet.')).not.toBeInTheDocument();
});

test('embedded journey defaults to page paths and exposes path filters', async () => {
  const { user } = render(<JourneysPage websiteId="website-1" embedded />);
  expect(screen.queryByText('Global controls')).not.toBeInTheDocument();
  expect(screen.getByTestId('journey')).toHaveTextContent('views|4||');
  expect(screen.queryByRole('row', { name: 'Events', exact: true })).not.toBeInTheDocument();
  await user.type(screen.getByRole('searchbox', { name: 'Entry page (exact path)' }), '/signup');
  await waitFor(() => expect(screen.getByTestId('journey')).toHaveTextContent('views|4|/signup|'), {
    timeout: 2000,
  });
  expect(
    screen.getByRole('searchbox', { name: 'Session includes page (exact path)' }),
  ).toBeInTheDocument();
});

test('embedded share funnels retain the section heading without editing controls', () => {
  state.pathname = '/share/test';
  render(<FunnelsPage websiteId="website-1" embedded />);
  expect(screen.getByRole('heading', { name: 'Funnels' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Create funnel/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Global controls')).not.toBeInTheDocument();
});
