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
    <Column gap>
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
              Create a funnel with 2–16 page or event steps. No prior events are required.
            </Text>
          </Column>
        )}
      >
        {data && (
          <Grid gap>
            {data.data?.map((report: any) => (
              <Panel key={report.id}>
                <Funnel {...report} startDate={startDate} endDate={endDate} />
              </Panel>
            ))}
          </Grid>
        )}
      </LoadingPanel>
    </Column>
  );
}
