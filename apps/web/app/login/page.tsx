import LoginClient from './LoginClient';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  // Có DIDI_WORK_URL nghĩa là đã bật kết nối DiDi Work: API từ chối mật khẩu riêng nên trang chỉ còn nút DiDi Work.
  return <LoginClient ssoOnly={Boolean(process.env.DIDI_WORK_URL)} />;
}
