import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/render';
import { FunnelEditForm } from './FunnelEditForm';

const state = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  stepCount: 15,
  realLookup: false,
  window: 60 as number | null | undefined,
}));
vi.mock('@/components/hooks', () => ({
  useMessages: () => ({
    t: (value: string) => value,
    messages: { noResultsFound: 'No results' },
    labels: {
      name: 'Name',
      window: 'Window',
      steps: 'Steps',
      add: 'Add',
      save: 'Save',
      cancel: 'Cancel',
      required: 'Required',
      viewedPage: 'Page',
      triggeredEvent: 'Event',
    },
  }),
  useTimezone: () => ({ fromUtc: (date: Date) => date }),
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
vi.mock('@/components/hooks/queries/useWebsiteValuesQuery', () => ({
  useWebsiteValuesQuery: () => ({ data: [], isLoading: false }),
}));
vi.mock('@/components/input/LookupField', async importOriginal => {
  const actual = await importOriginal<typeof import('@/components/input/LookupField')>();
  return {
    LookupField: (props: any) =>
      state.realLookup ? (
        <actual.LookupField {...props} />
      ) : (
        <input aria-label="Step value" value={props.value} onChange={props.onChange} />
      ),
  };
});
vi.mock('./EventDataFilterRow', () => ({
  EventDataFilterRow: () => null,
  useEventDataDateRange: () => ({ startAt: 1, endAt: 2 }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  state.realLookup = false;
  state.stepCount = 29;
  state.window = 60;
  state.mutateAsync.mockResolvedValue({});
});

test('allows adding step 30, blocks step 31, and submits all steps', async () => {
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  const add = screen.getByRole('button', { name: 'Add' });
  expect(add).toBeEnabled();
  await user.click(add);
  expect(screen.getAllByRole('textbox', { name: 'Step value' })).toHaveLength(30);
  expect(add).toBeDisabled();
  await user.type(screen.getAllByRole('textbox', { name: 'Step value' })[29], '/step-29');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalled());
  const submitted = state.mutateAsync.mock.calls[0][0];
  expect(submitted.parameters.steps).toHaveLength(30);
  expect(submitted.parameters.steps[29].value).toBe('/step-29');
});

test('opens an existing 30-step funnel without truncating it', () => {
  state.stepCount = 30;
  render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  expect(screen.getAllByRole('textbox', { name: 'Step value' })).toHaveLength(30);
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
  expect(screen.queryByText(/Leave blank for no time limit/)).not.toBeInTheDocument();
  expect(screen.queryByText(/The first step is the entrance/)).not.toBeInTheDocument();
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
  await waitFor(() =>
    expect(
      screen.getByText('Enter a positive number of minutes, or leave blank.'),
    ).toBeInTheDocument(),
  );
  expect(state.mutateAsync).not.toHaveBeenCalled();
});

test('a new funnel defaults to no time limit', () => {
  render(<FunnelEditForm websiteId="website-1" />);
  expect(screen.getByRole('textbox', { name: 'Window' })).toHaveValue('');
});

test('pasting six lines creates six event steps in order and ignores empty lines', async () => {
  const { user } = render(<FunnelEditForm websiteId="website-1" />);
  const names = [
    '营销页-进入页面',
    '营销页-点击免费使用',
    'SaaS-开始引导',
    '选择KOL',
    '切换品种',
    'K线看策略',
  ];
  await user.click(screen.getByRole('textbox', { name: 'Step value' }));
  await user.paste(` ${names.join('\r\n')} \r\n\r\n`);
  expect(
    screen
      .getAllByRole('textbox', { name: 'Step value' })
      .map(el => (el as HTMLInputElement).value),
  ).toEqual(names);
  expect(
    screen
      .getAllByRole('combobox', { name: 'Step type' })
      .every(el => (el as HTMLSelectElement).value === 'event'),
  ).toBe(true);
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Pasted funnel');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalled());
  expect(state.mutateAsync.mock.calls[0][0].parameters.steps.map(step => step.value)).toEqual(
    names,
  );
});

test('multiline paste inserts after the current row without overwriting following steps', async () => {
  state.stepCount = 3;
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  await user.click(screen.getAllByRole('textbox', { name: 'Step value' })[1]);
  await user.paste('first\nsecond');
  expect(
    screen
      .getAllByRole('textbox', { name: 'Step value' })
      .map(el => (el as HTMLInputElement).value),
  ).toEqual(['/step-0', 'first', 'second', '/step-2']);
});

test('rejects an overflowing paste atomically instead of truncating it', async () => {
  state.stepCount = 30;
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  await user.click(screen.getAllByRole('textbox', { name: 'Step value' })[0]);
  await user.paste('first\nsecond');
  expect(screen.getByRole('alert')).toHaveTextContent('No steps were changed');
  expect(screen.getAllByRole('textbox', { name: 'Step value' })).toHaveLength(30);
  expect(screen.getAllByRole('textbox', { name: 'Step value' })[0]).toHaveValue('/step-0');
});

test('single-line paste retains normal editing and does not add rows', async () => {
  const { user } = render(<FunnelEditForm websiteId="website-1" />);
  await user.click(screen.getByRole('textbox', { name: 'Step value' }));
  await user.paste('single event');
  expect(screen.getAllByRole('textbox', { name: 'Step value' })).toHaveLength(1);
  expect(screen.getByRole('textbox', { name: 'Step value' })).toHaveValue('single event');
  expect(screen.getByRole('combobox', { name: 'Step type' })).toHaveValue('path');
});

test('accepts a multiline paste that reaches exactly thirty steps', async () => {
  state.stepCount = 29;
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  await user.click(screen.getAllByRole('textbox', { name: 'Step value' })[28]);
  await user.paste('first\nsecond');
  expect(screen.getAllByRole('textbox', { name: 'Step value' })).toHaveLength(30);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
});

test('pasting steps after entering the name enables Save without another edit', async () => {
  const { user } = render(<FunnelEditForm websiteId="website-1" />);
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Pasted funnel');
  await user.click(screen.getByRole('textbox', { name: 'Step value' }));
  await user.paste(Array.from({ length: 18 }, (_, i) => `event-${i}`).join('\n'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalled());
  expect(state.mutateAsync.mock.calls[0][0].parameters.steps).toHaveLength(18);
});

test('real lookup combobox supports pasting eighteen events after the name', async () => {
  state.realLookup = true;
  const { user } = render(<FunnelEditForm websiteId="website-1" />);
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Pasted funnel');
  await user.click(screen.getByRole('combobox', { name: 'LookupField' }));
  await user.paste(Array.from({ length: 18 }, (_, i) => `event-${i}`).join('\n'));
  await user.tab();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalled());
  expect(state.mutateAsync.mock.calls[0][0].parameters.steps).toHaveLength(18);
});

test('an unchanged valid funnel can still be saved', async () => {
  state.stepCount = 18;
  state.window = null;
  const { user } = render(<FunnelEditForm id="report-1" websiteId="website-1" />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalledTimes(1));
  expect(state.mutateAsync.mock.calls[0][0].parameters.steps).toHaveLength(18);
});

test('an incomplete new funnel shows a validation error instead of silently disabling Save', async () => {
  const { user } = render(<FunnelEditForm websiteId="website-1" />);
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Incomplete funnel');
  await user.type(screen.getByRole('textbox', { name: 'Step value' }), 'entrance');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(screen.getByText('At least two steps are required')).toBeInTheDocument(),
  );
  expect(state.mutateAsync).not.toHaveBeenCalled();
});
