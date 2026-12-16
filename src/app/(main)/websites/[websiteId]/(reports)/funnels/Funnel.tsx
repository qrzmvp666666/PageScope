'use client';

import { Column, Row, Text } from '@talivia/react-zen';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useMessages, useNavigation } from '@/components/hooks';
import { useResultQuery } from '@/components/hooks/queries/useResultQuery';
import { ReportEditButton } from '@/components/input/ReportEditButton';
import { FUNNEL_STEPS_MAX } from '@/lib/constants';
import { funnelStages } from '@/lib/funnel-stages';
import type { FunnelStep } from '@/queries/sql/reports/getFunnel';
import type { JourneyTransition } from '@/queries/sql/reports/getJourney';
import { JourneyGraph } from '../journeys/Journey';
import styles from './Funnel.module.css';
import { FunnelEditForm } from './FunnelEditForm';
import type { FunnelProps } from './LinearFunnel';

export function Funnel({ id, name, type, parameters, websiteId }: FunnelProps) {
  const { t, labels } = useMessages();
  const { pathname } = useNavigation();
  const { data, error, isLoading } = useResultQuery<JourneyTransition[]>(type, {
    websiteId,
    ...parameters,
    view: 'flow',
  });
  const steps: FunnelStep[] = parameters.steps ?? [];
  const eventLabels = Object.fromEntries(
    steps.map((step, i) => [
      String(i),
      `${step.value}${step.filters?.length ? ` · ${step.filters.map(f => `${f.property} ${f.operator} ${f.value}`).join(', ')}` : ''}`,
    ]),
  );
  const stages = funnelStages(steps);
  const depth = Math.min(FUNNEL_STEPS_MAX, (stages.at(-1) ?? -1) + 1);
  return (
    <Column gap className={styles.funnel}>
      <Row justifyContent="space-between" alignItems="center" gap className={styles.header}>
        <Text size="lg" weight="bold" className={styles.title}>
          {name}
        </Text>
        {!pathname.includes('/share/') && (
          <ReportEditButton
            id={id}
            name={name}
            type={type}
            title={t(labels.funnel)}
            width="700px"
            height="600px"
          >
            {({ close }) => <FunnelEditForm id={id} websiteId={websiteId} onClose={close} />}
          </ReportEditButton>
        )}
      </Row>
      <LoadingPanel
        data={data}
        error={error}
        isLoading={isLoading}
        renderEmpty={() => (
          <Column gap style={{ padding: 32 }}>
            <Text weight="bold">No paths observed for this entrance</Text>
            <Text color="muted">
              Check the date range, entrance event and property filters. Paths appear automatically
              when matching events arrive.
            </Text>
          </Column>
        )}
      >
        <JourneyGraph
          data={data ?? []}
          steps={depth}
          pageLimit={16}
          eventLabels={eventLabels}
          stages={stages}
          fixedSteps
        />
      </LoadingPanel>
    </Column>
  );
}
