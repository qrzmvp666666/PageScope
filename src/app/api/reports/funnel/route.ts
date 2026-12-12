import { getQueryFilters, parseRequest, setWebsiteDate } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { reportResultSchema } from '@/lib/schema';
import { canViewWebsite } from '@/permissions';
import { type FunnelParameters, getFunnel } from '@/queries/sql';
import { getFunnelFlow } from '@/queries/sql/reports/getFunnelFlow';

export async function POST(request: Request) {
  const { auth, body, error } = await parseRequest(request, reportResultSchema);

  if (error) {
    return error();
  }

  const { websiteId } = body;

  if (!(await canViewWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const parameters = await setWebsiteDate(websiteId, body.parameters);
  const filters = await getQueryFilters(body.filters, websiteId);

  const query = parameters.view === 'flow' ? getFunnelFlow : getFunnel;
  const data = await query(websiteId, parameters as FunnelParameters, filters);

  return json(data);
}
