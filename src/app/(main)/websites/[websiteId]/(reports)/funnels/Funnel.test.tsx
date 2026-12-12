import { beforeEach, expect, test, vi } from 'vitest';
import type { FunnelResult } from '@/queries/sql/reports/getFunnel';
import { render, screen, waitFor, within } from '@/test/render';
import { formatFunnelPercent, getFunnelMetrics, getFunnelPath } from './funnel-chart';
import { LinearFunnel as Funnel } from './LinearFunnel';

const state = vi.hoisted(() => ({ data: [] as FunnelResult[], pathname: '/app/test' }));
vi.mock('@/components/hooks', async importOriginal => {
  const actual = await importOriginal<typeof import('@/components/hooks')>();
  return {
    ...actual,
    useNavigation: () => ({ pathname: state.pathname }),
    useMobile: () => ({ isMobile: false }),
  };
});
vi.mock('@/components/hooks/queries/useResultQuery', () => ({
  useResultQuery: () => ({ data: state.data, isLoading: false }),
}));
vi.mock('@/components/input/ReportEditButton', () => ({
  ReportEditButton: () => <button type="button">Edit funnel</button>,
}));
vi.mock('./FunnelEditForm', () => ({ FunnelEditForm: () => null }));

const props = {
  id: 'funnel-1',
  name: 'Activation funnel',
  type: 'funnel',
  parameters: {},
  websiteId: 'website-1',
};
function results(counts: number[]): FunnelResult[] {
  return counts.map((visitors, index) => ({
    type: index === 0 ? 'path' : 'event',
    value: index === 0 ? '/landing' : `event-${index}`,
    visitors,
    previous: 0,
    dropped: 0,
    dropoff: Number.NaN,
    remaining: Number.NaN,
    ...(index === 1 ? { filters: [{ property: 'plan', operator: 'eq', value: 'pro' }] } : {}),
  }));
}

beforeEach(() => {
  state.data = results([1355, 982, 528, 214, 132]);
  state.pathname = '/app/test';
});

test('draws one continuous proportional segment per step with correct summary and step loss', () => {
  const { container } = render(<Funnel {...props} />);
  expect(screen.getByText('9.7% conversion rate')).toBeInTheDocument();
  expect(screen.getByText('1,355 → 132 visitors')).toBeInTheDocument();
  expect(screen.getByText('−27.5%')).toBeInTheDocument();
  expect(screen.getByText('−46.2%')).toBeInTheDocument();
  expect(container.querySelectorAll('svg path')).toHaveLength(5);
  expect(screen.getAllByRole('button', { name: /conversion rate/i })).toHaveLength(5);
  expect(screen.getByRole('button', { name: 'Edit funnel' })).toBeInTheDocument();
});

test('opens details with exact counts, page/event types, conditions, and cumulative progress', async () => {
  const { user } = render(<Funnel {...props} />);
  const trigger = screen.getByRole('button', { name: 'Details' });
  await user.click(trigger);
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('/landing')).toBeInTheDocument();
  await user.click(within(dialog).getByText('event-1', { exact: true }));
  expect(within(dialog).getByText('plan Is pro')).toBeVisible();
  expect(within(dialog).getByText('982 · 72.5%')).toBeInTheDocument();
  expect(within(dialog).getAllByRole('meter')).toHaveLength(5);
  expect(within(dialog).getAllByRole('meter')[1]).toHaveAttribute('aria-valuenow', '72.5');
  expect(within(dialog).getAllByText('72.5%')).toHaveLength(2);
  expect(dialog.querySelectorAll('details')).toHaveLength(5);
  expect(dialog.querySelectorAll('details[open]')).toHaveLength(1);
  expect(within(dialog).getByText('373 · 27.5%')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(trigger).toHaveFocus());
});

test('shows step metrics on keyboard focus and dismisses the tooltip with Escape', async () => {
  const { user } = render(<Funnel {...props} />);
  await user.tab(); // Details
  await user.tab(); // Edit
  await user.tab(); // First step
  await user.tab(); // Second step
  const tooltip = await screen.findByRole('tooltip');
  expect(tooltip).toHaveTextContent('Conversion rate (Total): 72.5%');
  expect(tooltip).toHaveTextContent('Dropoff: 373 · 27.5%');
  expect(tooltip).toHaveTextContent('plan Is pro');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
});

test('retains details but hides editing on a shared report', () => {
  state.pathname = '/share/example/funnels';
  render(<Funnel {...props} />);
  expect(screen.getByRole('button', { name: 'Details' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit funnel' })).not.toBeInTheDocument();
});

test('handles zero visitors and 100% loss without invalid SVG geometry or rates', async () => {
  state.data = results([100, 0, 0]);
  const { container, user } = render(<Funnel {...props} />);
  expect(screen.getByText('0% conversion rate')).toBeInTheDocument();
  expect(screen.getByText('−100%')).toBeInTheDocument();
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  await user.click(screen.getByRole('button', { name: 'Details' }));
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByText('event-2', { exact: true }));
  expect(dialog).toHaveTextContent('Conversion rate (Previous): —');
});

test('empty-cohort metrics stay zero; zero-width bands are not inflated', () => {
  const metrics = getFunnelMetrics(results([0, 0]));
  expect(metrics.map(step => step.remaining)).toEqual([0, 0]);
  expect(formatFunnelPercent(metrics[1].conversion)).toBe('—');
  expect(formatFunnelPercent(Number.NaN)).toBe('—');
  expect(getFunnelPath(0, 0, 0)).toBe(
    'M 0 160 C 110 160, 110 160, 220 160 L 220 160 C 110 160, 110 160, 0 160 Z',
  );
  expect(getFunnelMetrics([])).toEqual([]);
});

test('renders all 16 steps and long names inside a horizontally scrollable chart', () => {
  state.data = results(Array.from({ length: 16 }, (_, index) => 160 - index * 10));
  state.data[15].value = '/a-very-long-path/'.repeat(10);
  const { container } = render(<Funnel {...props} />);
  expect(screen.getAllByRole('button', { name: /conversion rate/i })).toHaveLength(16);
  expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 3520 320');
  expect(container.querySelector('[style*="min-width"]')).toHaveStyle({ minWidth: '2880px' });
});

test('touch/click on a step opens accessible details', async () => {
  const { user } = render(<Funnel {...props} />);
  const step = screen.getByRole('button', { name: /^2\. event-1:/ });
  await user.click(step);
  expect(await screen.findByRole('dialog')).toHaveTextContent('plan Is pro');
  await user.keyboard('{Escape}');
  await waitFor(() => expect(step).toHaveFocus());
});

test('an entirely empty cohort renders finite zero rates in chart and details', async () => {
  state.data = results([0, 0, 0]);
  const { container, user } = render(<Funnel {...props} />);
  expect(screen.getByText('0% conversion rate')).toBeInTheDocument();
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  await user.click(screen.getByRole('button', { name: 'Details' }));
  for (const meter of screen.getAllByRole('meter')) {
    expect(meter).toHaveAttribute('aria-valuenow', '0');
  }
});

test('closes the compact details with the explicit close button', async () => {
  const { user } = render(<Funnel {...props} />);
  await user.click(screen.getByRole('button', { name: 'Details' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
