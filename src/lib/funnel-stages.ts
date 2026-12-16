import type { FunnelStep } from '@/queries/sql/reports/getFunnel';

// Node ids remain stable even when alternatives occupy the same visual stage.
export function funnelStages(steps: FunnelStep[]) {
  let column = -1;
  return steps.map((step, i) => {
    if (i < 2 || !step.parallel) column++;
    return column;
  });
}
