import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import SalesPipelineClient, { emptyPipeline, type Campaign, type PipelineData } from './SalesPipelineClient';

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

export default async function SalesPipelinePage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'customer.view');
  const canManage = hasPermission(currentUser, 'customer.manage');
  const [data, campaigns] = canView
    ? await Promise.all([apiGet<PipelineData>('/customers/opportunities', emptyPipeline), apiGet<Campaign[]>('/customers/campaigns', [])])
    : [emptyPipeline, [] as Campaign[]];
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">CRM</p>
          <h1>Sale Pipeline</h1>
          <p>Theo dõi cơ hội bán theo từng giai đoạn, từ tạo mới đến chốt đơn hoặc hủy</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem cơ hội bán" missingPermissions={['customer.view']} />
      {canView ? <SalesPipelineClient initialData={data} campaigns={campaigns} canManage={canManage} /> : null}
    </section>
  );
}
