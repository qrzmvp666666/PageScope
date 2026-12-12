'use client';
import { Column, Grid, ListItem, SearchField, Select } from '@talivia/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { Panel } from '@/components/common/Panel';
import { useDateRange, useMessages } from '@/components/hooks';
import { Journey } from './Journey';

const JOURNEY_STEPS = [2, 3, 4, 5, 6, 7];
const DEFAULT_STEP = 4;

export function JourneysPage({
  websiteId,
  embedded = false,
}: {
  websiteId: string;
  embedded?: boolean;
}) {
  const { t, labels } = useMessages();
  const {
    dateRange: { startDate, endDate },
  } = useDateRange();
  const [pageLimit, setPageLimit] = useState(6);
  const [steps, setSteps] = useState(DEFAULT_STEP);
  const [startStep, setStartStep] = useState('');
  const [endStep, setEndStep] = useState('');

  return (
    <Column gap style={{ minWidth: 0, width: '100%' }}>
      {!embedded && <WebsiteControls websiteId={websiteId} />}
      <Grid columns={{ base: 'minmax(0, 1fr)', md: 'repeat(4, minmax(0, 1fr))' }} gap>
        <Select label={t(labels.steps)} value={steps} defaultValue={steps} onChange={setSteps}>
          {JOURNEY_STEPS.map(step => (
            <ListItem key={step} id={step}>
              {step}
            </ListItem>
          ))}
        </Select>
        <Column style={{ minWidth: 0 }}>
          <SearchField
            label="Entry page (exact path)"
            aria-label="Entry page (exact path)"
            value={startStep}
            onSearch={setStartStep}
            delay={1000}
          />
        </Column>
        <Column style={{ minWidth: 0 }}>
          <SearchField
            label="Session includes page (exact path)"
            aria-label="Session includes page (exact path)"
            value={endStep}
            onSearch={setEndStep}
            delay={1000}
          />
        </Column>
        <Select label="Pages per step" value={pageLimit} onChange={setPageLimit}>
          {[4, 6, 8].map(n => (
            <ListItem key={n} id={n}>
              {n}
            </ListItem>
          ))}
        </Select>
      </Grid>
      <Panel title="Page journeys" allowFullscreen style={{ minWidth: 0 }}>
        <Journey
          websiteId={websiteId}
          startDate={startDate}
          endDate={endDate}
          steps={steps}
          startStep={startStep}
          endStep={endStep}
          view="views"
          pageLimit={pageLimit}
        />
      </Panel>
    </Column>
  );
}
