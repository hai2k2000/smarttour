import { createHmac, timingSafeEqual } from 'crypto';

// Vào SmartTour bằng tài khoản DiDi Work: DiDi Work ký một mã ngắn hạn, SmartTour kiểm chữ ký bằng khoá bí mật chung.
export const SSO_STATE_COOKIE = 'smarttour.sso.state';
export const SSO_STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
// shortcut: mã đã dùng chỉ nhớ trong bộ nhớ một tiến trình (mã sống 60 giây và còn bị ràng với cookie state); chạy nhiều tiến trình thì chuyển sang Redis.
const used = new Map<string, number>();

export function didiWorkSsoConfig(env: Record<string, string | undefined> = process.env) {
  const url = String(env.DIDI_WORK_URL || '').trim().replace(/\/+$/, '');
  const secret = String(env.DIDI_WORK_SSO_SECRET || '');
  return /^https?:\/\/[^/]+$/.test(url) && secret.length >= 32 ? { url, secret } : null;
}

export function cookieValue(header: string | string[] | undefined, name: string) {
  const text = Array.isArray(header) ? header.join(';') : header || '';
  const found = text.split(';').map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : undefined;
}

// Trả tên đăng nhập SmartTour (kèm id, họ tên, phòng ban bên DiDi Work) nếu mã đúng chữ ký, còn hạn, đúng state của trình duyệt này và chưa dùng; ngược lại trả null.
export function verifyDidiWorkSsoCode(code: unknown, state: string | undefined, secret: string, now = Date.now()) {
  const [payload, signature, extra] = String(code || '').split('.');
  if (!payload || !signature || extra !== undefined || !state) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  let data: { aud?: unknown; sub?: unknown; username?: unknown; name?: unknown; department?: unknown; state?: unknown; jti?: unknown; exp?: unknown };
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  } catch {
    return null;
  }
  if (
    data?.aud !== 'smarttour' ||
    data.state !== state ||
    typeof data.username !== 'string' ||
    !data.username ||
    typeof data.jti !== 'string' ||
    typeof data.exp !== 'number' ||
    !(data.exp > now) ||
    data.exp > now + 120_000
  ) {
    return null;
  }
  for (const [jti, expires] of used) if (expires <= now) used.delete(jti);
  if (used.has(data.jti)) return null;
  used.set(data.jti, data.exp);
  return {
    // Bản DiDi Work cũ chưa gửi sub.
    userId: typeof data.sub === 'string' && data.sub ? data.sub.slice(0, 80) : undefined,
    username: data.username.toLowerCase(),
    name: typeof data.name === 'string' ? data.name.trim().slice(0, 120) : '',
    department: typeof data.department === 'string' ? data.department.trim().slice(0, 120) : '',
  };
}

// Quyền và phòng ban SmartTour cho người đến từ một phòng ban DiDi Work.
// Không tự cấp quyền quản trị: phòng ban lạ (kể cả BOD) nhận quyền kinh doanh, quản trị SmartTour nâng quyền sau.
export function didiWorkDepartmentAccess(name: string) {
  const department = name.toLowerCase();
  const roleCode = department.includes('điều hành') ? 'operation' : department.includes('kế toán') ? 'accounting' : 'sales';
  // Quyền kinh doanh chỉ xem dữ liệu cùng phòng ban, nên phòng ban phải ghi đúng tên SmartTour đang dùng trên đơn hàng.
  const smartTourDepartment = roleCode === 'operation' ? 'Điều hành' : roleCode === 'accounting' ? 'Kế toán' : department.includes('kinh doanh') ? 'Nhân viên kinh doanh' : name;
  return { roleCode, department: smartTourDepartment || null };
}

// DiDi Work gọi API SmartTour bằng token ký cùng khoá chung, sống 60 giây; chỉ dùng cho các cổng đọc dành riêng cho DiDi Work.
export function verifyDidiWorkServiceToken(authorization: string | undefined, secret: string, now = Date.now()) {
  const [payload, signature, extra] = String(authorization || '').replace(/^Bearer\s+/i, '').split('.');
  if (!payload || !signature || extra !== undefined) return false;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data?.aud === 'smarttour-api' && typeof data.exp === 'number' && data.exp > now && data.exp <= now + 120_000;
  } catch {
    return false;
  }
}

// Chiều ngược lại: SmartTour gọi cổng đọc của DiDi Work, cũng token 60 giây ký khoá chung.
export function signDidiWorkServiceToken(secret: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ aud: 'didi-work-api', exp: now + 60_000 })).toString('base64url');
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`;
}
