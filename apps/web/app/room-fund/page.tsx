import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import RoomFundClient from './RoomFundClient';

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

export default async function RoomFundPage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'supplier.view');
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Điều hành Tour</p>
          <h1>Quỹ phòng</h1>
          <p>Xem số phòng còn lại của từng khách sạn theo ngày</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem quỹ phòng" missingPermissions={['supplier.view']} />
      {canView ? <RoomFundClient /> : null}
    </section>
  );
}
