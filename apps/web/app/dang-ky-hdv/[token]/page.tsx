import type { Metadata } from 'next';
import GuideRegistrationClient from './GuideRegistrationClient';

export const metadata: Metadata = {
  title: 'Đăng ký hướng dẫn viên',
  robots: { index: false, follow: false },
};

export default async function GuideRegistrationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuideRegistrationClient token={token} />;
}
