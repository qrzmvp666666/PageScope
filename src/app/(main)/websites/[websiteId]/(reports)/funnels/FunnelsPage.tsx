'use client';
import { Column, Grid, Text } from '@talivia/react-zen';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { SectionHeader } from '@/components/common/SectionHeader';
import { useDateRange, useNavigation } from '@/components/hooks';
import { useReportsQuery } from '@/components/hooks/queries/useReportsQuery';
import { Funnel } from './Funnel';
import { FunnelAddButton } from './FunnelAddButton';

export function FunnelsPage({
  websiteId,
  embedded = false,
}: {
  websiteId: string;
  embedded?: boolean;
}) {
  const { data, isLoading, error } = useReportsQuery({ websiteId, type: 'funnel' });
  const {
    dateRange: { startDate, endDate },
  } = useDateRange();
  const { pathname } = useNavigation();
  const isSharePage = pathname.includes('/share/');

  return (
    <Column gap style={{ minWidth: 0, maxWidth: '100%' }}>
      {!embedded && <WebsiteControls websiteId={websiteId} />}
      {(embedded || !isSharePage) && (
        <SectionHeader title={embedded ? 'Funnels' : undefined}>
          {!isSharePage && <FunnelAddButton websiteId={websiteId} />}
        </SectionHeader>
      )}
      <LoadingPanel
        data={data}
        isLoading={isLoading}
        error={error}
        isEmpty={data?.data?.length === 0}
        renderEmpty={() => (
          <Column alignItems="center" justifyContent="center" gap style={{ minHeight: 240 }}>
            <Text color="muted">No funnels yet.</Text>
            <Text color="muted">
              Select an entrance and up to 15 more pages or events. Actual paths branch
              automatically as users explore. No prior events are required.
            </Text>
          </Column>
        )}
      >
        {data && (
          <Grid gap columns="minmax(0, 1fr)" style={{ minWidth: 0, maxWidth: '100%' }}>
            {data.data?.map((report: any) => (
              <Panel key={report.id} style={{ minWidth: 0, maxWidth: '100%' }}>
                <Funnel {...report} startDate={startDate} endDate={endDate} />
              </Panel>
            ))}
          </Grid>
        )}
      </LoadingPanel>
    </Column>
  );
}
