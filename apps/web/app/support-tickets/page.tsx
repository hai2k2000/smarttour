'use client';

import { TicketBoard } from '@hai2k2000/aiagent/react';
import { useRouter } from 'next/navigation';

export default function SupportTicketsPage() {
  const router = useRouter();
  return (
    <section className="workspace">
      <TicketBoard title="Ticket hỗ trợ (Trợ lý AI)" onNavigate={(href) => router.push(href)} />
    </section>
  );
}
