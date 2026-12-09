import { serverAuthHeaders } from '../../serverAuth';
import { serverApiBase } from '../../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../../serverPermissions';
import CompanySettingsClient from './CompanySettingsClient';
import OrderCodeSettings from './OrderCodeSettings';
import OrderTermSettings from './OrderTermSettings';
import EmailTemplateSettings from './EmailTemplateSettings';
import FinanceCatalogSettings from './FinanceCatalogSettings';

export const dynamic = 'force-dynamic';
const apiBase = serverApiBase();

async function currentUser(): Promise<PermissionUser | null> {
  try {
    const response = await fetch(apiBase + '/api/auth/me', { cache: 'no-store', headers: await serverAuthHeaders() });
    return response.ok ? ((await response.json()) as PermissionUser) : null;
  } catch {
    return null;
  }
}

export default async function CompanySettingsPage() {
  const canManage = hasPermission(await currentUser(), 'system.config.manage');
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Cài đặt hệ thống</p>
          <h1>Cấu hình công ty</h1>
          <p>Thông tin công ty dùng trên chứng từ, trang lịch khởi hành công khai cấu trúc mã đơn, điều khoản mặc định và danh mục tài chính</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canManage} label="cấu hình hệ thống" missingPermissions={['system.config.manage']} />
      {canManage ? <CompanySettingsClient /> : null}
      {canManage ? <OrderCodeSettings /> : null}
      {canManage ? <OrderTermSettings /> : null}
      {canManage ? <FinanceCatalogSettings /> : null}
      {canManage ? <EmailTemplateSettings /> : null}
    </section>
  );
}
