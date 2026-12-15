import { serverApiBase } from '../serverApiBase';
import { serverAuthHeaders } from '../serverAuth';
import { hasPermission, type PermissionUser } from '../serverPermissions';
import AttendanceClient from './AttendanceClient';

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

export default async function AttendancePage() {
  const user = await currentUser();
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Nhân sự</p>
          <h1>Chấm công</h1>
          <p>Chấm công vào ca, ra ca mỗi ngày và xem bảng công theo tháng</p>
        </div>
      </header>
      <AttendanceClient canViewTeam={hasPermission(user, 'attendance.view')} />
    </section>
  );
}
