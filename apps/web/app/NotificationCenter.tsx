'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from './authFetch';

export type NotificationAlert = { key: string; label: string; count: number; href: string; tone: 'danger' | 'warning' | 'info' };
export type UserNotification = { id: string; kind: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };
type Summary = { items: UserNotification[]; unread: number; alerts: NotificationAlert[]; alertTotal: number };

const EMPTY: Summary = { items: [], unread: 0, alerts: [], alertTotal: 0 };
const POLL_MS = 60_000;

/** Bell data: the user's own notifications plus live to-do counts, refreshed every minute and when the tab regains focus. */
export function useNotifications(enabled: boolean) {
  const [summary, setSummary] = useState<Summary>(EMPTY);
  const reload = useCallback(async () => {
    try {
      const response = await authFetch('/api/notifications', { cache: 'no-store', headers: authHeaders() });
      if (!response.ok) return;
      const data = await response.json();
      setSummary({
        items: Array.isArray(data?.items) ? data.items : [],
        unread: Number(data?.unread) || 0,
        alerts: Array.isArray(data?.alerts) ? data.alerts : [],
        alertTotal: Number(data?.alertTotal) || 0,
      });
    } catch {
      // The bell is best effort; a failed refresh keeps the last numbers.
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void reload();
    const timer = window.setInterval(() => void reload(), POLL_MS);
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, reload]);
  const markRead = useCallback(async (ids?: string[]) => {
    setSummary((current) => {
      const now = new Date().toISOString();
      const items = current.items.map((item) => (!ids || ids.includes(item.id) ? { ...item, readAt: item.readAt ?? now } : item));
      return { ...current, items, unread: items.filter((item) => !item.readAt).length };
    });
    await authFetch('/api/notifications/read', { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify(ids ? { ids } : {}) }).catch(() => undefined);
  }, []);
  return { ...summary, badge: summary.unread + summary.alertTotal, reload, markRead };
}

function timeAgo(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return new Date(value).toLocaleDateString('vi-VN');
}

export function NotificationPanel({ data, onNavigate }: { data: ReturnType<typeof useNotifications>; onNavigate: () => void }) {
  return (
    <>
      <section>
        <h3>Việc chờ bạn</h3>
        {data.alerts.length ? data.alerts.map((alert) => (
          <Link key={alert.key} href={alert.href} className={`notificationAlert notificationAlert-${alert.tone}`} onClick={onNavigate}>
            <strong>{alert.label}</strong><span className="notificationCount">{alert.count}</span>
          </Link>
        )) : <p className="muted">Không có việc nào đang chờ.</p>}
      </section>
      <section>
        <div className="notificationHeader">
          <h3>Thông báo{data.unread ? ` (${data.unread} chưa đọc)` : ''}</h3>
          {data.unread ? <button type="button" className="linkButton" onClick={() => void data.markRead()}>Đánh dấu đã đọc</button> : null}
        </div>
        {data.items.length ? (
          <ul className="notificationList">
            {data.items.map((item) => {
              const content = <><strong>{item.title}</strong>{item.body ? <span>{item.body}</span> : null}<small>{timeAgo(item.createdAt)}</small></>;
              const className = `notificationItem${item.readAt ? '' : ' notificationUnread'}`;
              return (
                <li key={item.id}>
                  {item.link
                    ? <Link href={item.link} className={className} onClick={() => { void data.markRead([item.id]); onNavigate(); }}>{content}</Link>
                    : <button type="button" className={className} onClick={() => void data.markRead([item.id])}>{content}</button>}
                </li>
              );
            })}
          </ul>
        ) : <p className="muted">Chưa có thông báo.</p>}
      </section>
    </>
  );
}
