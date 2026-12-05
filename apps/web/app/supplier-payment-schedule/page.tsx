import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import SupplierPaymentScheduleClient, { emptyPaymentSchedule } from './SupplierPaymentScheduleClient';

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

export default async function SupplierPaymentSchedulePage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'finance.payment.view');
  const canExport = hasPermission(currentUser, 'order.export');
  const data = canView ? await apiGet('/operation-vouchers/payment-schedule?take=200', emptyPaymentSchedule) : emptyPaymentSchedule;
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Điều hành Tour</p>
          <h1>Lịch thanh toán nhà cung cấp</h1>
          <p>Theo dõi các đợt thanh toán dịch vụ và hạn trả cho nhà cung cấp</p>
        </div>
      </header>
      <ServerPermissionNotice
        allowed={canView}
        label="xem lịch thanh toán nhà cung cấp"
        missingPermissions={['finance.payment.view']}
      />
      {canView ? <SupplierPaymentScheduleClient initialData={data} canExport={canExport} /> : null}
    </section>
  );
}
