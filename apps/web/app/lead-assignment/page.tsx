import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import LeadAssignmentClient, { type Campaign } from './LeadAssignmentClient';

export const dynamic = 'force-dynamic';
const apiBase = serverApiBase();

async function apiGet<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(apiBase + '/api' + path, { cache: 'no-store', headers: await serverAuthHeaders() });
    if (!response.ok) return fallback;
    return (await response.json()) as T;
  } catch {
    return fallback;
  }
}

export default async function LeadAssignmentPage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'customer.view');
  const canManage = hasPermission(currentUser, 'customer.manage');
  const campaigns = canView ? await apiGet<Campaign[]>('/customers/campaigns', []) : [];
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">CRM</p>
          <h1>Chia số Sale</h1>
          <p>Chia khách hàng mới cho nhân viên kinh doanh và theo dõi tỷ lệ chốt đơn theo chiến dịch</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem chia số sale" missingPermissions={['customer.view']} />
      {canView ? <LeadAssignmentClient campaigns={campaigns} canManage={canManage} /> : null}
    </section>
  );
}
