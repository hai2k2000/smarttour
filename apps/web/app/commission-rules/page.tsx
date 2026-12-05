import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import CommissionRulesClient, { type CommissionRule } from './CommissionRulesClient';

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

export default async function CommissionRulesPage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'commission.view');
  const canManage = hasPermission(currentUser, 'commission.manage');
  const rules = canView ? await apiGet<CommissionRule[]>('/commission-rules', []) : [];
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Hoa Hồng</p>
          <h1>Thiết lập % hoa hồng</h1>
          <p>Tỷ lệ hoa hồng theo loại đơn và mốc doanh số, dùng khi đồng bộ báo cáo hoa hồng</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem thiết lập hoa hồng" missingPermissions={['commission.view']} />
      {canView ? <CommissionRulesClient initialRules={rules} canManage={canManage} /> : null}
    </section>
  );
}
