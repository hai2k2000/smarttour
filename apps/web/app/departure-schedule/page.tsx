import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import DepartureScheduleClient, { type DepartureData } from './DepartureScheduleClient';
export const dynamic = 'force-dynamic';
const apiBase = serverApiBase();
const emptyData: DepartureData = {
  summary: { groups: 0, pax: 0, upcoming: 0, running: 0, completed: 0, unsettled: 0, cancelled: 0 },
  rows: [],
};
async function apiGet<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(apiBase + '/api' + path, {
      cache: 'no-store',
      headers: await serverAuthHeaders(),
    });
    if (!response.ok) return fallback;
    return (await response.json()) as T;
  } catch {
    return fallback;
  }
}
export default async function DepartureSchedulePage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'order.view');
  const data = canView ? await apiGet('/order-center/departures?take=200', emptyData) : emptyData;
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Điều hành Tour</p>
          <h1>Lịch khởi hành</h1>
        </div>
      </header>
      <ServerPermissionNotice
        allowed={canView}
        label="xem lịch khởi hành"
        missingPermissions={['order.view']}
      />
      {canView ? <DepartureScheduleClient initialData={data} /> : null}
    </section>
  );
}
