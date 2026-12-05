import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import OrderCenterClient from './OrderCenterClient';

export const dynamic = 'force-dynamic';

const apiBase = serverApiBase();
const emptyDashboard = { total: 0, upcoming: 0, running: 0, completed: 0, cancelled: 0, unpaid: 0, unpaidCost: 0, revenue: 0, cost: 0, profit: 0 };

async function apiGet<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(`${apiBase}/api${path}`, { cache: 'no-store', headers: await serverAuthHeaders() });
    if (!response.ok) return fallback;
    return response.json();
  } catch {
    return fallback;
  }
}

export default async function OrderCenterPage({ searchParams }: { searchParams: Promise<{ salesChannel?: string }> }) {
  const params = await searchParams;
  const salesChannel = params.salesChannel === 'ONLINE' ? 'ONLINE' : undefined;
  const query = salesChannel ? `&salesChannel=${salesChannel}` : '';
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canViewOrders = hasPermission(currentUser, 'order.view');
  const canExportOrders = hasPermission(currentUser, 'order.export');
  const [dashboard, orders] = canViewOrders ? await Promise.all([
    apiGet(`/order-center/dashboard${salesChannel ? `?salesChannel=${salesChannel}` : ''}`, emptyDashboard),
    apiGet('/order-center?compact=true&take=100' + query, []),
  ]) : [emptyDashboard, []];

  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Trung tam don hang</p>
          <h1>Trung tâm đơn hàng</h1>
        </div>
        <div className="pageHeaderActions">
          <span className="statusPill">Tất cả đơn hàng</span>
          <span className="statusPill statusPillNeutral">Nhân sự vận hành</span>
        </div>
      </header>
      <ServerPermissionNotice allowed={canViewOrders} label={'xem trung t\u00e2m \u0111\u01a1n h\u00e0ng'} missingPermissions={['order.view']} />
      {canViewOrders ? (
        <OrderCenterClient initialDashboard={dashboard} initialOrders={orders} canExportOrders={canExportOrders} initialSalesChannel={salesChannel || ''} />
      ) : null}
    </section>
  );
}
