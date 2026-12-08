import type { Metadata } from 'next';
import SurveyClient from './SurveyClient';

export const metadata: Metadata = {
  title: 'Đánh giá chuyến đi',
  robots: { index: false, follow: false },
};

export default async function SurveyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SurveyClient token={token} />;
}
