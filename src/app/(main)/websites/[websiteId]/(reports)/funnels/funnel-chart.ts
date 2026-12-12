import type { FunnelResult } from '@/queries/sql/reports/getFunnel';

export const FUNNEL_STEP_WIDTH = 220;
export const FUNNEL_CHART_HEIGHT = 320;

// Derive ratios from counts: empty funnels must not render NaN/Infinity, and
// cumulative conversion must not be confused with conversion from the last step.
export function getFunnelMetrics(steps: FunnelResult[]) {
  const entered = steps[0]?.visitors ?? 0;
  return steps.map((step, index) => {
    const previous = steps[index - 1]?.visitors ?? 0;
    return {
      ...step,
      remaining: entered > 0 ? step.visitors / entered : 0,
      previous,
      dropped: index > 0 ? Math.max(0, previous - step.visitors) : 0,
      dropoff: previous > 0 ? Math.max(0, 1 - step.visitors / previous) : 0,
      conversion:
        index === 0 ? (entered > 0 ? 1 : 0) : previous > 0 ? step.visitors / previous : null,
    };
  });
}

export function getFunnelPath(ratio: number, nextRatio: number, index: number) {
  const x = index * FUNNEL_STEP_WIDTH;
  const end = x + FUNNEL_STEP_WIDTH;
  const middle = x + FUNNEL_STEP_WIDTH / 2;
  const center = FUNNEL_CHART_HEIGHT / 2;
  // No artificial minimum thickness: zero visitors really means zero width.
  const half = Math.max(0, Math.min(1, ratio)) * 140;
  const nextHalf = Math.max(0, Math.min(1, nextRatio)) * 140;
  return [
    `M ${x} ${center - half}`,
    `C ${middle} ${center - half}, ${middle} ${center - nextHalf}, ${end} ${center - nextHalf}`,
    `L ${end} ${center + nextHalf}`,
    `C ${middle} ${center + nextHalf}, ${middle} ${center + half}, ${x} ${center + half}`,
    'Z',
  ].join(' ');
}

export function formatFunnelPercent(ratio: number | null) {
  return ratio === null || !Number.isFinite(ratio) ? '—' : `${+(ratio * 100).toFixed(1)}%`;
}
