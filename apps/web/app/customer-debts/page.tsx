import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import CustomerDebtsClient from './CustomerDebtsClient';

export const dynamic = 'force-dynamic';

const apiBase = serverApiBase();
const emptyData = { rows: [], totals: { totalRevenue: 0, paidAmount: 0, remainingRevenue: 0 } };

async function apiGet<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(apiBase + '/api' + path, {
      cache: 'no-store',
      headers: await serverAuthHeaders(),
    });
    if (!response.ok) return fallback;
    return response.json();
  } catch {
    return fallback;
  }
}

export default async function CustomerDebtsPage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'order.view');
  const canExport = hasPermission(currentUser, 'order.export');
  const data = canView ? await apiGet('/order-center?hasDebt=true&compact=true&take=100', emptyData) : emptyData;

  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Công nợ</p>
          <h1>Công nợ khách hàng</h1>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem công nợ khách hàng" missingPermissions={['order.view']} />
      {canView ? <CustomerDebtsClient initialData={data} canExport={canExport} /> : null}
    </section>
  );
}
