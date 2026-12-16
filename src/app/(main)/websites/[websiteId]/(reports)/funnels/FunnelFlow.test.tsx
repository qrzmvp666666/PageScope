import { beforeEach, expect, test, vi } from 'vitest';
import type { JourneyTransition } from '@/queries/sql/reports/getJourney';
import { render, screen } from '@/test/render';
import { Funnel } from './Funnel';

const state = vi.hoisted(() => ({
  data: [] as JourneyTransition[],
  pathname: '/app/funnels',
  isLoading: false,
  error: undefined as unknown,
  query: vi.fn(),
}));
vi.mock('@/components/hooks', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/hooks')>()),
  useNavigation: () => ({ pathname: state.pathname }),
}));
vi.mock('@/components/hooks/queries/useResultQuery', () => ({
  useResultQuery: (_: string, parameters: unknown) => {
    state.query(parameters);
    return { data: state.data, isLoading: state.isLoading, error: state.error };
  },
}));
vi.mock('@/components/input/ReportEditButton', () => ({
  ReportEditButton: () => <button type="button">Edit funnel</button>,
}));
vi.mock('./FunnelEditForm', () => ({ FunnelEditForm: () => null }));
vi.mock('./LinearFunnel', () => ({ LinearFunnel: () => <div>Legacy ordered funnel</div> }));
const props = {
  id: 'funnel-1',
  name: 'SaaS conversion paths',
  type: 'funnel',
  websiteId: 'website-1',
  parameters: {
    steps: [
      { type: 'path', value: '/landing' },
      { type: 'event', value: 'paywall' },
      { type: 'event', value: 'community' },
      { type: 'event', value: 'pay' },
    ],
  },
};
beforeEach(() => {
  vi.clearAllMocks();
  state.pathname = '/app/funnels';
  state.error = undefined;
  state.isLoading = false;
  state.data = [
    { step: 1, source: '0', target: '1', count: 4 },
    { step: 2, source: '1', target: '2', count: 2 },
    { step: 2, source: '1', target: '3', count: 1 },
    { step: 2, source: '1', target: null, count: 1 },
    { step: 3, source: '2', target: null, count: 2 },
    { step: 4, source: '3', target: null, count: 1 },
  ];
});
test('defaults to configured forward branching paths and requests flow results', () => {
  const { container } = render(<Funnel {...props} />);
  expect(screen.queryByRole('button', { name: 'Sankey · actual paths' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ordered funnel' })).not.toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Funnel event flow diagram' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'community, step 3, 2 sessions' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'pay, step 4, 1 sessions' })).toBeInTheDocument();
  expect(state.query).toHaveBeenCalledWith(expect.objectContaining({ view: 'flow' }));
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});
test('node inspection shows actual outgoing branches and can be cleared with Escape', async () => {
  const { user } = render(<Funnel {...props} />);
  await user.click(screen.getByRole('button', { name: 'paywall, step 2, 4 sessions' }));
  expect(screen.getByText('Next events')).toBeInTheDocument();
  expect(screen.getAllByText('2 · 50.0%').length).toBeGreaterThan(0);
  expect(screen.getByText('Clear selection ×')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByText('Next events')).not.toBeInTheDocument();
});
test('supports keyboard node selection in the only available Sankey view', async () => {
  const { user } = render(<Funnel {...props} />);
  screen.getByRole('button', { name: 'paywall, step 2, 4 sessions' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.getByText('Next events')).toBeInTheDocument();
});
test('preserves configuration and editing for an empty flow', () => {
  state.data = [];
  render(<Funnel {...props} />);
  expect(screen.getByText('No paths observed for this entrance')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit funnel' })).toBeInTheDocument();
});
test('shared flows hide editing', () => {
  state.pathname = '/share/example/funnels';
  render(<Funnel {...props} />);
  expect(screen.queryByRole('button', { name: 'Edit funnel' })).not.toBeInTheDocument();
});

test('uses slim Sankey nodes and renders stage metrics separately', () => {
  const { container } = render(<Funnel {...props} />);
  expect(screen.getByRole('table', { name: 'Sankey stage metrics' })).toBeInTheDocument();
  expect(
    screen.getByRole('rowheader', { name: '% directly from previous step' }),
  ).toBeInTheDocument();
  const node = container.querySelector('svg g[role="button"] rect');
  expect(node).toHaveAttribute('width', '8');
});

test('renders the thirtieth observed step', () => {
  state.data = Array.from({ length: 30 }, (_, i) => ({
    step: i + 1,
    source: String(i),
    target: i === 29 ? null : String(i + 1),
    count: 1,
  }));
  render(
    <Funnel
      {...props}
      parameters={{
        steps: Array.from({ length: 30 }, (_, i) => ({ type: 'event', value: String(i) })),
      }}
    />,
  );
  expect(screen.getByRole('button', { name: '29, step 30, 1 sessions' })).toBeInTheDocument();
});

test('only displays configured event paths without synthetic no-next-event nodes', () => {
  render(<Funnel {...props} />);
  expect(screen.queryByRole('button', { name: /No next selected event/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'paywall, step 2, 4 sessions' })).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Sankey stage metrics' })).toBeInTheDocument();
});

test('keeps unreached configured stages visible and counts cross-column branches', () => {
  state.data = [
    { step: 1, source: '0', target: '3', count: 2 },
    { step: 1, source: '0', target: null, count: 1 },
    { step: 4, source: '3', target: null, count: 2 },
  ];
  render(<Funnel {...props} />);
  expect(screen.getByRole('button', { name: 'paywall, step 2, 0 sessions' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'community, step 3, 0 sessions' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'pay, step 4, 2 sessions' })).toBeInTheDocument();
  expect(screen.getByText('/landing → pay: 2 sessions · 66.7% of source')).toBeInTheDocument();
});
test('configured alternatives share a column and keep their own counts', () => {
  state.data[5].step = 3;
  const steps = props.parameters.steps.map((step, i) =>
    i === 3 ? { ...step, parallel: true } : step,
  );
  render(<Funnel {...props} parameters={{ steps }} />);
  expect(screen.getByRole('button', { name: 'community, step 3, 2 sessions' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'pay, step 3, 1 sessions' })).toBeInTheDocument();
  expect(screen.queryByText('Step 4')).not.toBeInTheDocument();
});
