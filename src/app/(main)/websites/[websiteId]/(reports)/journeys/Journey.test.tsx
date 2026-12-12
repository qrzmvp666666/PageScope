import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { Journey } from './Journey';

const state = vi.hoisted(() => ({
  data: [] as any[],
  loading: false,
  error: null as Error | null,
}));
const query = vi.hoisted(() => vi.fn());
vi.mock('@/components/hooks/queries/useResultQuery', () => ({
  useResultQuery: (...args: any[]) => {
    query(...args);
    return { data: state.data, error: state.error, isLoading: state.loading };
  },
}));
const props = {
  websiteId: 'website-1',
  startDate: new Date('2026-12-01'),
  endDate: new Date('2026-12-12'),
  steps: 3,
};
beforeEach(() => {
  state.data = [
    { step: 1, source: '/', target: '/pricing', count: 10 },
    { step: 2, source: '/pricing', target: null, count: 10 },
  ];
  state.error = null;
  state.loading = false;
});
test('requests pageviews and selected dates, exposes accessible nodes and node details', async () => {
  const { user } = render(<Journey {...props} />);
  expect(query).toHaveBeenLastCalledWith(
    'journey',
    expect.objectContaining({ eventType: 1, startDate: props.startDate, endDate: props.endDate }),
  );
  await user.click(screen.getByRole('button', { name: '/pricing, step 2, 10 sessions' }));
  expect(screen.getByText('Previous pages')).toBeInTheDocument();
  expect(screen.getByText('Next pages')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Clear selection ×' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Clear selection ×' }));
  expect(screen.queryByText('Previous pages')).not.toBeInTheDocument();
});
test('selection resets when results change', async () => {
  const { user, rerender } = render(<Journey {...props} />);
  await user.click(screen.getByRole('button', { name: '/pricing, step 2, 10 sessions' }));
  state.data = [...state.data];
  rerender(<Journey {...props} />);
  expect(screen.queryByText('Previous pages')).not.toBeInTheDocument();
});
test('empty results never show a misleading zero-traffic chart', () => {
  state.data = [];
  render(<Journey {...props} />);
  expect(
    screen.queryByRole('group', { name: 'Page journey flow diagram' }),
  ).not.toBeInTheDocument();
});

test('Other pages reveals every underlying path rather than losing the long tail', async () => {
  state.data = Array.from({ length: 8 }, (_, i) => ({
    step: 1,
    source: `/page-${i}`,
    target: null,
    count: 1,
  }));
  const { user } = render(<Journey {...props} pageLimit={4} />);
  await user.click(screen.getByRole('button', { name: 'Other pages, step 1, 4 sessions' }));
  expect(screen.getByText('Pages in this group')).toBeInTheDocument();
  for (let i = 4; i < 8; i++) expect(screen.getByText(`/page-${i}`)).toBeInTheDocument();
});
