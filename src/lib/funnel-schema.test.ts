import { expect, test } from 'vitest';
import { funnelReportSchema, reportResultSchema } from './schema';

function funnel(stepCount: number) {
  return {
    type: 'funnel',
    parameters: {
      startDate: '2026-12-01',
      endDate: '2026-12-12',
      window: 60,
      steps: Array.from({ length: stepCount }, (_, i) => ({
        type: i % 2 ? 'event' : 'path',
        value: i % 2 ? `event_${i}` : `/step-${i}`,
      })),
    },
  };
}

test.each([2, 8, 9, 16, 17, 30])('accepts a %i-step funnel', count => {
  expect(funnelReportSchema.safeParse(funnel(count)).success).toBe(true);
  expect(
    reportResultSchema.safeParse({
      ...funnel(count),
      websiteId: 'f3380e0d-4292-412c-b63e-20e1b0f6f790',
      filters: {},
    }).success,
  ).toBe(true);
});

test.each([0, 1, 31])('rejects a %i-step funnel', count => {
  expect(funnelReportSchema.safeParse(funnel(count)).success).toBe(false);
});

test.each([undefined, null, '', '   '])('normalizes an empty window %s to unlimited', window => {
  const input = funnel(2);
  const result = funnelReportSchema.parse({
    ...input,
    parameters: { ...input.parameters, window },
  });
  expect(result.parameters.window).toBeNull();
  expect(
    reportResultSchema.safeParse({
      ...input,
      parameters: { ...input.parameters, window },
      websiteId: 'f3380e0d-4292-412c-b63e-20e1b0f6f790',
      filters: {},
    }).success,
  ).toBe(true);
});

test.each([60, '60', '0.5'])('retains a positive window %s', window => {
  const input = funnel(2);
  expect(
    funnelReportSchema.parse({ ...input, parameters: { ...input.parameters, window } }).parameters
      .window,
  ).toBe(Number(window));
});

test.each([0, -1, 'abc', 'Infinity', Number.NaN])('rejects an invalid window %s', window => {
  const input = funnel(2);
  expect(
    funnelReportSchema.safeParse({ ...input, parameters: { ...input.parameters, window } }).success,
  ).toBe(false);
});

test.each(['flow', 'linear'])('accepts funnel view %s without altering saved steps', view => {
  const input = funnel(3);
  const parsed = funnelReportSchema.parse({ ...input, parameters: { ...input.parameters, view } });
  expect(parsed.parameters.view).toBe(view);
  expect(parsed.parameters.steps).toEqual(input.parameters.steps);
});

test('rejects unsupported funnel visualization modes', () => {
  const input = funnel(2);
  expect(
    funnelReportSchema.safeParse({ ...input, parameters: { ...input.parameters, view: 'unknown' } })
      .success,
  ).toBe(false);
});
