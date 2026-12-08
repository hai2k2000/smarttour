/** Display helpers for the vehicle pages (pure, shared with the contract test). */

export type ExpiryState = 'expired' | 'soon' | 'ok' | 'none';

export const scheduleStatusLabels: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
  COMPLETED: 'Hoàn thành',
};

export const scheduleStatusColors: Record<string, string> = {
  PENDING: '#fef3c7',
  APPROVED: '#dbeafe',
  REJECTED: '#fee2e2',
  CANCELLED: '#f3f4f6',
  COMPLETED: '#dcfce7',
};

export const expiryLabels: Record<ExpiryState, string> = { expired: 'Đã hết hạn', soon: 'Sắp hết hạn', ok: 'Còn hạn', none: 'Chưa nhập' };

export type SpanLike = { id: string; vehicleId: string | null; startAt: string; endAt: string; status: string };

/** Vehicles that already hold an approved trip overlapping this request (pending requests never block). */
export function busyVehicleIds(request: { id: string; startAt: string; endAt: string }, schedules: SpanLike[]) {
  const start = new Date(request.startAt).getTime();
  const end = new Date(request.endAt).getTime();
  const busy = new Set<string>();
  for (const row of schedules) {
    if (row.id === request.id || !row.vehicleId) continue;
    if (row.status !== 'APPROVED' && row.status !== 'COMPLETED') continue;
    if (new Date(row.startAt).getTime() < end && new Date(row.endAt).getTime() > start) busy.add(row.vehicleId);
  }
  return busy;
}

/** datetime-local value (browser time) <-> ISO. */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(value: string) {
  return value ? new Date(value).toISOString() : '';
}

export function formatTrip(startAt: string, endAt: string) {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' };
  return `${new Date(startAt).toLocaleString('vi-VN', options)} → ${new Date(endAt).toLocaleString('vi-VN', options)}`;
}

export function money(value: number) {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value || 0)) + ' đ';
}
