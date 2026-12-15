'use client';

import { useRouter } from 'next/navigation';
import { ReactNode, useState } from 'react';
import { authFetch } from '../authFetch';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

export type WorkspaceTab = { key: string; label: string; count?: number; content: ReactNode };

/** Tab nhỏ trong các thẻ bàn làm việc; nội dung từng tab đã render sẵn ở server. */
export function WorkspaceTabs({ tabs, className = 'workspaceTaskTabs' }: { tabs: WorkspaceTab[]; className?: string }) {
  const [active, setActive] = useState(tabs[0]?.key);
  const current = tabs.find((tab) => tab.key === active) || tabs[0];
  return (
    <>
      <div className={`${className} workspaceTabButtons`} role="tablist">
        {tabs.map((tab) => (
          <button key={tab.key} type="button" role="tab" aria-selected={tab.key === current?.key} className={tab.key === current?.key ? 'active' : ''} onClick={() => setActive(tab.key)}>
            {tab.label}{tab.count === undefined ? '' : ` (${tab.count})`}
          </button>
        ))}
      </div>
      <div role="tabpanel">{current?.content}</div>
    </>
  );
}

export function MarkAllReadButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function markAll() {
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${API_URL}/api/notifications/read`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!response.ok) throw new Error();
      router.refresh();
    } catch {
      setError('Chưa đánh dấu được, thử lại sau.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="workspaceMarkRead">
      <button type="button" className="linkButton" onClick={markAll} disabled={busy || disabled}>{busy ? 'Đang đánh dấu...' : 'Đánh dấu đọc tất cả'}</button>
      {error ? <small className="mutedText" role="alert">{error}</small> : null}
    </span>
  );
}
