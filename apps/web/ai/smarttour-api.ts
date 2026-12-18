import { failure, type AgentUser } from '@hai2k2000/aiagent';
import { serverApiBase } from '../app/serverApiBase';

// Mọi công cụ của trợ lý đọc dữ liệu qua chính API SmartTour bằng phiên đăng nhập của người đang chat,
// nên quyền (RequirePermissions) và phạm vi dữ liệu (chi nhánh/phòng ban) giống hệt khi họ mở màn hình.
// Trợ lý không ghi gì: chỉ GET. Ghi là việc của thẻ nháp, người dùng tự bấm Lưu trên trình duyệt.

export const AUTH_COOKIE = 'smarttour.auth.token';

export type SmartTourUser = {
  id: string;
  name?: string | null;
  username?: string | null;
  gender?: string | null;
  branch?: string | null;
  department?: string | null;
  dataScope?: string;
  permissions?: string[];
  roles?: { code: string; name: string }[];
};

export function readAuthToken(request: Request) {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === AUTH_COOKIE) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function authHeaders(token: string) {
  return { Accept: 'application/json', Cookie: `${AUTH_COOKIE}=${encodeURIComponent(token)}` };
}

export async function fetchCurrentUser(token: string): Promise<SmartTourUser | null> {
  try {
    const response = await fetch(`${serverApiBase()}/api/auth/me`, { headers: authHeaders(token), cache: 'no-store' });
    if (!response.ok) return null;
    return (await response.json()) as SmartTourUser;
  } catch {
    return null;
  }
}

export function permissionsOf(user: AgentUser) {
  const list = user.extra?.permissions;
  return Array.isArray(list) ? (list as string[]) : [];
}

export function can(user: AgentUser, ...permissions: string[]) {
  const owned = permissionsOf(user);
  return owned.includes('*') || permissions.every((permission) => owned.includes(permission));
}

type Query = Record<string, string | number | boolean | undefined | null>;

/** GET /api/<path> bằng phiên của người dùng. Lỗi quyền/lỗi mạng trả `failure` tiếng Việt cho mô hình. */
export async function apiGet<T = unknown>(user: AgentUser, path: string, query: Query = {}): Promise<{ ok: true; data: T } | { ok: false; error: ReturnType<typeof failure> }> {
  const token = typeof user.extra?.token === 'string' ? user.extra.token : '';
  if (!token) return { ok: false, error: failure('Phiên đăng nhập đã hết, nhờ người dùng tải lại trang.') };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const url = `${serverApiBase()}/api${path}${search.size ? `?${search}` : ''}`;
  try {
    const response = await fetch(url, { headers: authHeaders(token), cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    if (response.status === 401) return { ok: false, error: failure('Phiên đăng nhập đã hết, nhờ người dùng đăng nhập lại.') };
    if (response.status === 403) return { ok: false, error: failure('Người dùng không có quyền xem dữ liệu này trong SmartTour. Nói rõ cho họ, không thử cách khác.') };
    if (response.status === 404) return { ok: false, error: failure('Không tìm thấy dữ liệu (có thể đã xoá hoặc ngoài phạm vi chi nhánh/phòng ban).') };
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
      const message = typeof body?.message === 'string' ? body.message : `lỗi ${response.status}`;
      return { ok: false, error: failure(`SmartTour trả lỗi: ${message}`) };
    }
    return { ok: true, data: (await response.json()) as T };
  } catch {
    throw new Error(`Không gọi được API SmartTour (${path})`);
  }
}

/** Bỏ trường rỗng, cắt chuỗi dài, giới hạn mảng con: giữ ngữ cảnh gọn để tiết kiệm token. */
export function slim(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'string') return value.length > 600 ? `${value.slice(0, 600)}…` : value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    if (depth > 3) return `${value.length} mục`;
    const items = value.slice(0, 30).map((item) => slim(item, depth + 1)).filter((item) => item !== undefined);
    return value.length > 30 ? [...items, `… còn ${value.length - 30} mục`] : items;
  }
  if (depth > 4) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SKIP_KEYS.has(key)) continue;
    const next = slim(child, depth + 1);
    if (next === undefined || (Array.isArray(next) && next.length === 0)) continue;
    out[key] = next;
  }
  return Object.keys(out).length ? out : undefined;
}

// Trường kỹ thuật hoặc nhạy cảm, không cần cho trợ lý.
const SKIP_KEYS = new Set([
  'createdAt', 'updatedAt', 'deletedAt', 'createdBy', 'updatedBy', 'categoryId', 'customerId', 'supplierId',
  'bankAccountNumber', 'bankAccountName', 'bankName', 'identityNo', 'passportNo', 'passwordHash', 'token', 'surveyToken',
]);

export function pick<T extends Record<string, unknown>>(row: T, keys: string[]) {
  const out: Record<string, unknown> = {};
  for (const key of keys) if (row[key] !== null && row[key] !== undefined && row[key] !== '') out[key] = row[key];
  return out;
}

export function rowsOf(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === 'object') {
    const box = data as Record<string, unknown>;
    for (const key of ['rows', 'items', 'data']) if (Array.isArray(box[key])) return box[key] as Record<string, unknown>[];
  }
  return [];
}
