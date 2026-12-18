'use client';

import { AgentAdminSettings } from '@hai2k2000/aiagent/react';
import { useEffect, useState } from 'react';
import { authFetch } from '../../authFetch';
import { PermissionNotice, usePermissions } from '../../usePermissions';

type StaffRow = { id: string; name?: string | null; username?: string | null; roles?: { name?: string; role?: { name?: string } }[] };

function browserApiBase() {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
  if (!apiBase || apiBase.includes('smarttour-api-1')) return '';
  return apiBase.replace(/\/$/, '');
}

/** Cài đặt Trợ lý AI cho quản trị: hạn mức lượt hỏi, ngân sách tháng, loại tệp được đọc, bật/tắt theo người. */
export default function AiSettingsPage() {
  const { can, permissionsReady } = usePermissions();
  const allowed = can('system.config.manage');
  const [users, setUsers] = useState<{ id: string; name: string; role: string }[]>([]);

  useEffect(() => {
    if (!allowed) return;
    authFetch(`${browserApiBase()}/api/auth/users`, { headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows: StaffRow[] | { rows?: StaffRow[] }) => {
        const list = Array.isArray(rows) ? rows : rows.rows ?? [];
        setUsers(list.map((row) => ({
          id: row.id,
          name: row.name || row.username || row.id,
          role: row.roles?.map((role) => role.name ?? role.role?.name).filter(Boolean).join(', ') || '',
        })));
      })
      .catch(() => setUsers([]));
  }, [allowed]);

  if (!permissionsReady) return null;
  if (!allowed) return <PermissionNotice allowed={false} label="Cài đặt Trợ lý AI" missingPermissions={['system.config.manage']} />;
  return (
    <section className="workspace">
      <AgentAdminSettings users={users} title="Cài đặt Trợ lý AI" />
    </section>
  );
}
