import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/render';
import { FunnelEditForm } from './FunnelEditForm';

const state = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  stepCount: 15,
  window: 60 as number | null | undefined,
}));
vi.mock('@/components/hooks', () => ({
  useMessages: () => ({
    t: (value: string) => value,
    labels: {
      name: 'Name',
      window: 'Window',
      steps: 'Steps',
      add: 'Add',
      save: 'Save',
      cancel: 'Cancel',
      required: 'Required',
    },
  }),
  useMobile: () => ({ isMobile: false }),
  useApi: () => ({ get: vi.fn(), useQuery: () => ({ data: [] }) }),
  useUpdateQuery: () => ({ mutateAsync: state.mutateAsync, touch: vi.fn() }),
}));
vi.mock('@/components/hooks/queries/useReportQuery', () => ({
  useReportQuery: (id?: string) => ({
    data: id
      ? {
          name: 'Long funnel',
          parameters: {
            window: state.window,
            steps: Array.from({ length: state.stepCount }, (_, i) => ({
              type: 'path',
              value: `/step-${i}`,
            })),
          },
        }
      : undefined,
    isLoading: false,
  }),
}));
vi.mock('@/components/input/ActionSelect', () => ({
  ActionSelect: ({ value, onChange }: any) => (
    <select aria-label="Step type" value={value} onChange={onChange}>
      <option value="path">Page</option>
      <option value="event">Event</option>
    </select>
  ),
}));
vi.mock('@/components/input/LookupField', () => ({
  LookupField: ({ value, onChange }: any) => (
    <input aria-label="Step value" value={value} onChange={onChange} />
  ),
}));
vi.mock('./EventDataFilterRow', () => ({
  EventDataFilterRow: () => null,
  useEventDataDateRange: () => ({ startAt: 1, endAt: 2 }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  state.stepCount = 15;
  state.window = 60;
  state.mutateAsync.mockResolvedValue({});
});

test('allows adding step 16, blocks step 17, and submits all steps', async () => {
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  const add = screen.getByRole('button', { name: 'Add' });
  expect(add).toBeEnabled();
  await user.click(add);
  expect(screen.getAllByRole('textbox', { name: 'Step value' })).toHaveLength(16);
  expect(add).toBeDisabled();
  await user.type(screen.getAllByRole('textbox', { name: 'Step value' })[15], '/step-15');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalled());
  const submitted = state.mutateAsync.mock.calls[0][0];
  expect(submitted.parameters.steps).toHaveLength(16);
  expect(submitted.parameters.steps[15].value).toBe('/step-15');
});

test('opens an existing 16-step funnel without truncating it', () => {
  state.stepCount = 16;
  render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  expect(screen.getAllByRole('textbox', { name: 'Step value' })).toHaveLength(16);
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
});

test('clearing an existing window saves null instead of zero or the old default', async () => {
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  const window = screen.getByRole('textbox', { name: 'Window' });
  expect(window).toHaveValue('60');
  await user.clear(window);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalled());
  expect(state.mutateAsync.mock.calls[0][0].parameters.window).toBeNull();
});

test.each([null, undefined])('reopening an unlimited window %s stays empty', window => {
  state.window = window;
  render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  expect(screen.getByRole('textbox', { name: 'Window' })).toHaveValue('');
  expect(screen.getByPlaceholderText('No time limit')).toBeInTheDocument();
  expect(screen.getByText(/Leave blank for no time limit/)).toBeInTheDocument();
});

test('entering minutes saves a numeric window', async () => {
  state.window = null;
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  await user.type(screen.getByRole('textbox', { name: 'Window' }), '30');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalled());
  expect(state.mutateAsync.mock.calls[0][0].parameters.window).toBe(30);
});

test.each(['0', '-1', 'abc'])('rejects invalid window %s without saving', async window => {
  state.window = null;
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  await user.type(screen.getByRole('textbox', { name: 'Window' }), window);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled());
  expect(state.mutateAsync).not.toHaveBeenCalled();
});

test('a new funnel defaults to no time limit', () => {
  render(<FunnelEditForm websiteId="website-1" />);
  expect(screen.getByRole('textbox', { name: 'Window' })).toHaveValue('');
});
