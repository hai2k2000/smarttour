import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import CustomerCareClient from './CustomerCareClient';

async function get<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(`${serverApiBase()}/api${path}`, { cache: 'no-store', headers: await serverAuthHeaders() });
    return response.ok ? response.json() : fallback;
  } catch { return fallback; }
}

export default async function CustomerCarePage() {
  const user = await get<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(user, 'customer.view');
  const rows = canView ? await get('/customers/care-tasks?take=500', []) : [];
  const summary = canView ? await get('/customers/care-tasks/summary', { today: 0, overdue: 0, upcoming: 0 }) : { today: 0, overdue: 0, upcoming: 0 };
  return <section className="workspace"><header className="pageHeader"><div><p className="eyebrow">CRM</p><h1>Lịch hẹn khách hàng</h1></div></header><ServerPermissionNotice allowed={canView} label="xem lịch hẹn khách hàng" missingPermissions={['customer.view']} />{canView && <CustomerCareClient initialRows={rows} initialSummary={summary} canManage={hasPermission(user, 'customer.manage')} />}</section>;
}
