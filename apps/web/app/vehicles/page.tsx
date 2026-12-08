import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import VehiclesClient from './VehiclesClient';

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

export default async function VehiclesPage() {
  const user = await currentUser();
  const canView = hasPermission(user, 'vehicle.view');
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Quản lý xe</p>
          <h1>Kho xe và lịch điều xe</h1>
          <p>Đặt xe cho đoàn, duyệt và gán xe có kiểm tra trùng lịch, theo dõi đăng kiểm và hiệu suất từng xe</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem quản lý xe" missingPermissions={['vehicle.view']} />
      {canView ? <VehiclesClient /> : null}
    </section>
  );
}
