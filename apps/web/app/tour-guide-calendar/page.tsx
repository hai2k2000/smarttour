import { serverAuthHeaders } from '../serverAuth';
import { serverApiBase } from '../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../serverPermissions';
import TourGuideCalendarClient, { emptyGuideCalendar, type GuideCalendarData } from './TourGuideCalendarClient';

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

export default async function TourGuideCalendarPage() {
  const currentUser = await apiGet<PermissionUser | null>('/auth/me', null);
  const canView = hasPermission(currentUser, 'guide.view');
  const data = canView ? await apiGet<GuideCalendarData>('/tour-guides/schedules', emptyGuideCalendar) : emptyGuideCalendar;
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Điều hành Tour</p>
          <h1>Lịch điều hướng dẫn viên</h1>
          <p>Xem lịch bận của từng hướng dẫn viên theo ngày và phát hiện lịch trùng</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem lịch hướng dẫn viên" missingPermissions={['guide.view']} />
      {canView ? <TourGuideCalendarClient initialData={data} /> : null}
    </section>
  );
}
