import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import SupplierDebtsClient, { emptySupplierDebt, type SupplierCategoryOption, type SupplierDebtData } from './SupplierDebtsClient';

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

export default async function SupplierDebtsPage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'finance.debt.view');
  const canExport = hasPermission(currentUser, 'finance.payment.export');
  const canViewSuppliers = hasPermission(currentUser, 'supplier.view');
  const [data, categories] = canView
    ? await Promise.all([
      apiGet<SupplierDebtData>('/finance/debt/suppliers?take=500', emptySupplierDebt),
      canViewSuppliers ? apiGet<SupplierCategoryOption[]>('/supplier-categories', []) : Promise.resolve([]),
    ])
    : [emptySupplierDebt, []];
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Điều hành Tour</p>
          <h1>Báo cáo công nợ nhà cung cấp</h1>
          <p>Số phải trả, đã trả và tuổi nợ của từng nhà cung cấp</p>
        </div>
      </header>
      <ServerPermissionNotice
        allowed={canView}
        label="xem công nợ nhà cung cấp"
        missingPermissions={['finance.debt.view']}
      />
      {canView ? (
        <SupplierDebtsClient
          initialData={data}
          categories={Array.isArray(categories) ? categories : []}
          canExport={canExport}
        />
      ) : null}
    </section>
  );
}
