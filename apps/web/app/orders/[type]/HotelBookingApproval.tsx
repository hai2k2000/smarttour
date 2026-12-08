'use client';

import { useState } from 'react';
import { authFetch, authJsonHeaders } from '../../authFetch';

export type BookingApprovalInfo = {
  bookingApprovalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  bookingApprovedBy?: string | null;
  bookingApprovedAt?: string | null;
  bookingRejectReason?: string | null;
};

export function pickBookingApproval(order: Record<string, unknown> | null | undefined): BookingApprovalInfo {
  if (!order) return {};
  return {
    bookingApprovalStatus: (order.bookingApprovalStatus as BookingApprovalInfo['bookingApprovalStatus']) ?? null,
    bookingApprovedBy: (order.bookingApprovedBy as string | null) ?? null,
    bookingApprovedAt: (order.bookingApprovedAt as string | null) ?? null,
    bookingRejectReason: (order.bookingRejectReason as string | null) ?? null,
  };
}

export const HOTEL_STAGE_LABELS: Record<string, string> = {
  QUOTA_HOLD: 'Quỹ ôm',
  BOOKING: 'Đang booking',
  BOOKED: 'Đặt phòng',
  COMPLETED: 'Hoàn thành',
};

const STATUS_LABELS = { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối' } as const;
const STATUS_CLASS = { PENDING: 'status-holding', APPROVED: 'status-confirmed', REJECTED: 'status-cancelled' } as const;

/** Hotel booking approval bar (TourKit: a booking counts in reports only once approved). */
export default function HotelBookingApproval({ apiBase, typePath, orderId, info, canApprove, onChanged }: { apiBase: string; typePath: string; orderId: string; info: BookingApprovalInfo; canApprove: boolean; onChanged(order: Record<string, unknown>, message: string): void }) {
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const status = info.bookingApprovalStatus;
  if (!status) return null;

  async function decide(decision: 'APPROVED' | 'REJECTED' | 'PENDING') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${apiBase}/api/orders/${typePath}/${orderId}/booking-approval`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ decision, reason: reason.trim() || undefined }) });
      const data = (await response.json().catch(() => null)) as (Record<string, unknown> & { message?: string | string[] }) | null;
      if (!response.ok || !data) throw new Error(Array.isArray(data?.message) ? data?.message.join('; ') : (data?.message as string) || `HTTP ${response.status}`);
      setRejecting(false);
      setReason('');
      onChanged(data, decision === 'APPROVED' ? 'Đã duyệt booking. Số liệu booking được tính vào báo cáo.' : decision === 'REJECTED' ? 'Đã từ chối booking.' : 'Đã đưa booking về chờ duyệt.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không cập nhật được duyệt booking.');
    } finally {
      setBusy(false);
    }
  }

  const when = info.bookingApprovedAt ? new Date(info.bookingApprovedAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '';
  return (
    <section className="hotelBookingApproval" aria-label="Duyệt booking">
      <div>
        <span className={`statusPill ${STATUS_CLASS[status]}`}>{STATUS_LABELS[status]}</span>
        <span className="hotelBookingApprovalText">
          {status === 'PENDING' ? 'Booking chưa được duyệt nên chưa tính vào báo cáo.' : `${status === 'APPROVED' ? 'Duyệt' : 'Từ chối'} bởi ${info.bookingApprovedBy || '-'}${when ? ` lúc ${when}` : ''}.`}
          {status === 'REJECTED' && info.bookingRejectReason ? ` Lý do: ${info.bookingRejectReason}` : ''}
        </span>
      </div>
      {canApprove ? (
        <div className="hotelBookingApprovalActions">
          {rejecting ? (
            <>
              <input aria-label="Lý do từ chối" placeholder="Lý do từ chối" value={reason} onChange={(event) => setReason(event.target.value)} />
              <button type="button" className="dangerButton" disabled={busy || !reason.trim()} onClick={() => decide('REJECTED')}>Xác nhận từ chối</button>
              <button type="button" className="secondaryButton" disabled={busy} onClick={() => setRejecting(false)}>Bỏ qua</button>
            </>
          ) : (
            <>
              {status !== 'APPROVED' ? <button type="button" disabled={busy} onClick={() => decide('APPROVED')}>Duyệt booking</button> : null}
              {status !== 'REJECTED' ? <button type="button" className="dangerButton" disabled={busy} onClick={() => setRejecting(true)}>Từ chối</button> : null}
              {status !== 'PENDING' ? <button type="button" className="secondaryButton" disabled={busy} onClick={() => decide('PENDING')}>Đưa về chờ duyệt</button> : null}
            </>
          )}
        </div>
      ) : null}
      {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
    </section>
  );
}
