import { Button, Column, Grid, Icon, Row, Text, Tooltip, TooltipTrigger } from '@talivia/react-zen';
import { type CSSProperties, useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useMessages, useMobile, useNavigation, useOperatorLabels } from '@/components/hooks';
import { useResultQuery } from '@/components/hooks/queries/useResultQuery';
import { File, X } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { ReportEditButton } from '@/components/input/ReportEditButton';
import { Lightning } from '@/components/svg';
import type { FunnelResult } from '@/queries/sql/reports/getFunnel';
import styles from './Funnel.module.css';
import { FunnelEditForm } from './FunnelEditForm';
import {
  FUNNEL_CHART_HEIGHT,
  FUNNEL_STEP_WIDTH,
  formatFunnelPercent,
  getFunnelMetrics,
  getFunnelPath,
} from './funnel-chart';

export interface FunnelProps {
  id: string;
  name: string;
  type: string;
  parameters: Record<string, any>;
  websiteId: string;
}

export function LinearFunnel({ id, name, type, parameters, websiteId }: FunnelProps) {
  const { t, labels } = useMessages();
  const { pathname } = useNavigation();
  const { isMobile } = useMobile();
  const isSharePage = pathname.includes('/share/');
  const { data, error, isLoading } = useResultQuery<Array<FunnelResult>>(type, {
    websiteId,
    ...parameters,
    view: 'linear',
  });
  const operatorLabels = useOperatorLabels();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const steps = getFunnelMetrics(data ?? []);
  const entered = steps[0]?.visitors ?? 0;
  const completed = steps.at(-1)?.visitors ?? 0;
  const overall = formatFunnelPercent(entered > 0 ? completed / entered : 0);
  const number = (value: number) => value.toLocaleString();

  const stepConditions = (step: FunnelResult) =>
    step.filters?.map((filter, index) => (
      <span key={index} className={styles.condition}>
        {filter.property} {operatorLabels[filter.operator] ?? filter.operator} {filter.value}
      </span>
    ));

  const details = (
    <DialogButton
      isOpen={detailsOpen}
      onOpenChange={setDetailsOpen}
      label={t(labels.details)}
      title={
        <span className={styles.detailTitle}>
          {name}
          {!isMobile && (
            <Button
              variant="quiet"
              aria-label="Close"
              className={styles.detailClose}
              onPress={() => setDetailsOpen(false)}
            >
              <Icon>
                <X />
              </Icon>
            </Button>
          )}
          <span className={styles.detailsSummary}>
            {number(entered)} → {number(completed)} {t(labels.visitors).toLowerCase()} · {overall}{' '}
            {t(labels.conversionRate).toLowerCase()}
          </span>
        </span>
      }
      variant="quiet"
      size="sm"
      width="1040px"
      className={styles.detailsButton}
    >
      <div className={styles.details}>
        {steps.map((step, index) => (
          <details key={index} className={styles.detailStep}>
            <summary className={styles.detailRow}>
              <strong className={styles.detailName}>{step.value}</strong>
              <div
                role="meter"
                aria-label={`${step.value}: ${t(labels.conversionRate)} (${t(labels.total)})`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={+(step.remaining * 100).toFixed(1)}
                className={styles.progress}
              >
                <span style={{ width: `${step.remaining * 100}%` }} />
              </div>
              <span className={styles.detailCount}>
                {number(step.visitors)} · {formatFunnelPercent(step.remaining)}
              </span>
            </summary>
            <div className={styles.detailExpanded}>
              <span className={styles.stepType}>
                <Icon>{step.type === 'path' ? <File /> : <Lightning />}</Icon>
                {t(step.type === 'path' ? labels.viewedPage : labels.triggeredEvent)}
              </span>
              {stepConditions(step)}
              <div className={styles.detailMetrics}>
                <span>
                  {t(labels.conversionRate)} ({t(labels.total)}):{' '}
                  <b>{formatFunnelPercent(step.remaining)}</b>
                </span>
                {index > 0 && (
                  <>
                    <span>
                      {t(labels.conversionRate)} ({t(labels.previous)}):{' '}
                      <b>{formatFunnelPercent(step.conversion)}</b>
                    </span>
                    <span>
                      {t(labels.dropoff)}:{' '}
                      <b>
                        {number(step.dropped)} ·{' '}
                        {step.previous > 0 ? formatFunnelPercent(step.dropoff) : '—'}
                      </b>
                    </span>
                  </>
                )}
              </div>
            </div>
          </details>
        ))}
      </div>
    </DialogButton>
  );

  return (
    <LoadingPanel data={data} isLoading={isLoading} error={error}>
      <Grid gap className={styles.funnel}>
        <Row justifyContent="space-between" alignItems="center" gap className={styles.header}>
          <Text size="lg" weight="bold" className={styles.title}>
            {name}
          </Text>
          <Row alignItems="center" gap="2">
            <Button
              variant="quiet"
              size="sm"
              className={styles.detailsButton}
              onPress={() => setDetailsOpen(true)}
            >
              {t(labels.details)}
            </Button>
            {details}
            {!isSharePage && (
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
        </Row>
        <Column gap="2" className={styles.summary}>
          <Text weight="bold" className={styles.conversion}>
            {overall} {t(labels.conversionRate).toLowerCase()}
          </Text>
          <Text color="muted">
            {number(entered)} → {number(completed)} {t(labels.visitors).toLowerCase()}
          </Text>
        </Column>
        <div className={styles.scroll}>
          <div
            className={styles.chart}
            style={{ '--step-count': steps.length, minWidth: steps.length * 180 } as CSSProperties}
          >
            <svg
              className={styles.flow}
              viewBox={`0 0 ${steps.length * FUNNEL_STEP_WIDTH} ${FUNNEL_CHART_HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {steps.map((step, index) => (
                <path
                  key={index}
                  d={getFunnelPath(
                    step.remaining,
                    steps[index + 1]?.remaining ?? step.remaining,
                    index,
                  )}
                  fill={`rgba(255, 126, 50, ${0.92 - (index / Math.max(steps.length - 1, 1)) * 0.66})`}
                  stroke="#f98243"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            {steps.map((step, index) => (
              <div key={index} className={styles.step}>
                {index > 0 && (
                  <span className={styles.dropoff}>
                    {step.previous > 0
                      ? `${step.dropoff > 0 ? '−' : ''}${formatFunnelPercent(step.dropoff)}`
                      : '—'}
                    <span aria-hidden="true">→</span>
                  </span>
                )}
                <TooltipTrigger delay={0}>
                  <Button
                    variant="quiet"
                    className={`border-0 ${styles.stepTarget}`}
                    onPress={() => setDetailsOpen(true)}
                    aria-label={`${index + 1}. ${step.value}: ${number(step.visitors)} ${t(labels.visitors)}, ${formatFunnelPercent(step.remaining)} ${t(labels.conversionRate)}`}
                  >
                    <span className={styles.stepLabel}>
                      <strong>
                        {number(step.visitors)} <span>{t(labels.visitors).toLowerCase()}</span>
                      </strong>
                      <span className={styles.stepValue}>{step.value}</span>
                    </span>
                  </Button>
                  <Tooltip placement="top" className="talivia-tooltip">
                    <div className={styles.tooltip}>
                      <strong>{step.value}</strong>
                      <span>
                        {t(labels.visitors)}: {number(step.visitors)}
                      </span>
                      <span>
                        {t(labels.conversionRate)} ({t(labels.total)}):{' '}
                        {formatFunnelPercent(step.remaining)}
                      </span>
                      {index > 0 && (
                        <>
                          <span>
                            {t(labels.conversionRate)} ({t(labels.previous)}):{' '}
                            {formatFunnelPercent(step.conversion)}
                          </span>
                          <span>
                            {t(labels.dropoff)}: {number(step.dropped)} ·{' '}
                            {step.previous > 0 ? formatFunnelPercent(step.dropoff) : '—'}
                          </span>
                        </>
                      )}
                      {stepConditions(step)}
                    </div>
                  </Tooltip>
                </TooltipTrigger>
              </div>
            ))}
          </div>
        </div>
      </Grid>
    </LoadingPanel>
  );
}
