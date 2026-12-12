'use client';

import type { ReactNode } from 'react';
import styles from './Journey.module.css';

/** Chart and metrics share one native scroll area, revealed on hover or focus. */
export function FlowViewport({
  children,
  width,
  enabled = true,
}: {
  children: ReactNode;
  width: number;
  enabled?: boolean;
}) {
  if (!enabled) return children;
  return (
    <div className={styles.viewport}>
      <div
        className={styles.scrollViewport}
        role="region"
        aria-label="Scrollable Sankey chart and metrics"
        tabIndex={0}
      >
        <div style={{ width }}>{children}</div>
      </div>
    </div>
  );
}
