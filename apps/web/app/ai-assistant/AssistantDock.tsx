'use client';

import { AgentPanel } from '@hai2k2000/aiagent/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EmailDraftCard, QuoteConvertCard, TourOptionsCompareCard, TourProgramDraftCard, TourQuoteDraftCard, TourQuoteUpdateCard } from './TourDraftCards';

const cardRenderers = {
  tour_quote_draft: TourQuoteDraftCard,
  tour_program_draft: TourProgramDraftCard,
  tour_quote_update: TourQuoteUpdateCard,
  quote_convert_draft: QuoteConvertCard,
  tour_options_compare: TourOptionsCompareCard,
  email_draft: EmailDraftCard,
};

/** Thanh Trợ lý AI bên phải, chỉ hiện khi đã đăng nhập. */
export default function AssistantDock() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      try {
        const stored = JSON.parse(window.localStorage.getItem('smarttour.auth.user') || 'null') as { id?: string } | null;
        setUserId(stored?.id ?? null);
      } catch {
        setUserId(null);
      }
    };
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);

  if (!userId) return null;
  return <AgentPanel key={userId} userId={userId} title="Trợ lý AI" bubbleLabel="Hỏi Trợ lý AI" onNavigate={(href) => router.push(href)} cardRenderers={cardRenderers} />;
}
