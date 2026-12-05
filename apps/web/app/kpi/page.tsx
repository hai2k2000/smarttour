import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import KpiClient from './KpiClient';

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

export default async function KpiPage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'report.view');
  const canManage = hasPermission(currentUser, 'kpi.manage');
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">KPIs</p>
          <h1>Thiết lập KPI</h1>
          <p>Đặt chỉ tiêu doanh thu và số đơn theo tháng cho nhân viên hoặc chi nhánh, so với kết quả thực tế</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem KPI" missingPermissions={['report.view']} />
      {canView ? <KpiClient canManage={canManage} /> : null}
    </section>
  );
}
