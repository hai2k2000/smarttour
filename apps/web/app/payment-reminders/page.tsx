import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import PaymentRemindersClient from './PaymentRemindersClient';
export const dynamic = 'force-dynamic';
const empty = { rows: [], summary: { SOS: 0, LEVEL1: 0, TODAY: 0, SOON: 0 } };
export default async function PaymentRemindersPage() {
  const headers = await serverAuthHeaders(); const base = serverApiBase();
  const me = await fetch(base + '/api/auth/me', { headers, cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null) as PermissionUser | null;
  const canView = hasPermission(me, 'finance.debt.view'); const canAdjust = hasPermission(me, 'finance.debt.adjust'); const canExport = hasPermission(me, 'order.export');
  const data = canView ? await fetch(base + '/api/payment-reminders?take=100', { headers, cache: 'no-store' }).then(r => r.ok ? r.json() : empty).catch(() => empty) : empty;
  return <section className="workspace orderWorkspace"><header className="pageHeader"><div><p className="eyebrow">Công nợ</p><h1>Nhắc nợ khách hàng</h1></div></header><ServerPermissionNotice allowed={canView} label="xem nhắc nợ khách hàng" missingPermissions={['finance.debt.view']} />{canView ? <PaymentRemindersClient initialData={data} canAdjust={canAdjust} canExport={canExport} /> : null}</section>;
}
