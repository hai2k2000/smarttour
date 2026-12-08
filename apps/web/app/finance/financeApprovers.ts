'use client';

import { useEffect, useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

export type FinanceApprover = { id: string; name: string; branch?: string | null; department?: string | null };

/** People who can be named as "Người duyệt" on receipts or payments (users holding the approve permission). */
export function useFinanceApprovers(kind: 'receipts' | 'payments', enabled: boolean) {
  const [approvers, setApprovers] = useState<FinanceApprover[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    authFetch(`${API_URL}/api/finance/${kind}/approvers`, { cache: 'no-store', headers: authHeaders() })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows: unknown) => { if (active) setApprovers(Array.isArray(rows) ? rows as FinanceApprover[] : []); })
      .catch(() => { if (active) setApprovers([]); });
    return () => { active = false; };
  }, [kind, enabled]);
  return approvers;
}

export function approverLabel(approver: FinanceApprover) {
  const unit = [approver.branch, approver.department].filter(Boolean).join(' / ');
  return unit ? `${approver.name} (${unit})` : approver.name;
}
