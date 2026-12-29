import { createHmac, randomUUID } from 'crypto';

// Đăng nhập chung cho DiDi Work: SmartTour ký một mã dùng một lần, DiDi Work kiểm chữ ký bằng cùng khoá bí mật.
const CODE_TTL_MS = 60_000;
export const SSO_STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

type SsoUser = { id: string; username?: string | null; name?: string | null };

export function didiWorkSsoConfig(env: Record<string, string | undefined> = process.env) {
  const url = String(env.DIDI_WORK_URL || '').trim().replace(/\/+$/, '');
  const secret = String(env.DIDI_WORK_SSO_SECRET || '');
  return /^https?:\/\/[^/]+$/.test(url) && secret.length >= 32 ? { url, secret } : null;
}

export function didiWorkSsoCode(user: SsoUser, state: string, secret: string, now = Date.now()) {
  const payload = Buffer.from(
    JSON.stringify({
      aud: 'didi-work',
      sub: user.id,
      username: user.username || '',
      name: user.name || '',
      state,
      jti: randomUUID(),
      exp: now + CODE_TTL_MS,
    }),
  ).toString('base64url');
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`;
}
