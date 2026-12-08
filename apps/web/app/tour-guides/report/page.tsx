import { serverAuthHeaders } from '../../serverAuth';
import { serverApiBase } from '../../serverApiBase';
import { ServerPermissionNotice, hasPermission, type PermissionUser } from '../../serverPermissions';
import GuideReportClient from './GuideReportClient';

export const dynamic = 'force-dynamic';

async function currentUser(): Promise<PermissionUser | null> {
  try {
    const response = await fetch(serverApiBase() + '/api/auth/me', { cache: 'no-store', headers: await serverAuthHeaders() });
    return response.ok ? ((await response.json()) as PermissionUser) : null;
  } catch {
    return null;
  }
}

export default async function GuideReportPage() {
  const canView = hasPermission(await currentUser(), 'guide.view');
  return (
    <section className="workspace orderWorkspace">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Hướng dẫn viên</p>
          <h1>Báo cáo hướng dẫn viên</h1>
          <p>Số tour, ngày dẫn, lượt khách và điểm đánh giá của khách theo từng hướng dẫn viên</p>
        </div>
      </header>
      <ServerPermissionNotice allowed={canView} label="xem báo cáo hướng dẫn viên" missingPermissions={['guide.view']} />
      {canView ? <GuideReportClient /> : null}
    </section>
  );
}
