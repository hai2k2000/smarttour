'use client';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { viStatus } from '../i18n';

export type FinanceCatalogKind = 'RECEIPT_TYPE' | 'PAYMENT_TYPE' | 'PAYMENT_METHOD';
export type FinanceCatalogEntry = { kind: FinanceCatalogKind; code: string; label: string; defaultLabel: string; active: boolean; locked: boolean };

// One shared copy per page load: every form and table reads the same names.
let cached: FinanceCatalogEntry[] | null = null;
let pending: Promise<FinanceCatalogEntry[]> | null = null;

export function loadFinanceCatalog(force = false) {
  if (force) {
    cached = null;
    pending = null;
  }
  if (cached) return Promise.resolve(cached);
  pending ??= authFetch('/api/settings/finance-catalog', { cache: 'no-store', headers: authHeaders() })
    .then((response) => (response.ok ? response.json() : []))
    .then((rows: FinanceCatalogEntry[]) => {
      cached = Array.isArray(rows) ? rows : [];
      return cached;
    })
    .catch(() => {
      pending = null;
      return [];
    });
  return pending;
}

/** Company name for a finance code (falls back to the built-in Vietnamese label). */
export function catalogLabel(entries: FinanceCatalogEntry[], code: unknown, kind?: FinanceCatalogKind) {
  const key = String(code ?? '').trim();
  const entry = entries.find((item) => item.code === key && (!kind || item.kind === kind));
  return entry?.label || viStatus(key);
}

/** Codes offered in a select: active ones, plus the current value so an old voucher still shows its type. */
export function catalogOptions(entries: FinanceCatalogEntry[], kind: FinanceCatalogKind, fallback: string[], current?: string) {
  const own = entries.filter((item) => item.kind === kind);
  if (!own.length) return fallback.map((code) => ({ code, label: viStatus(code) }));
  return own.filter((item) => item.active || item.code === current).map((item) => ({ code: item.code, label: item.label }));
}

export function useFinanceCatalog() {
  const [entries, setEntries] = useState<FinanceCatalogEntry[]>(cached || []);
  useEffect(() => {
    let alive = true;
    void loadFinanceCatalog().then((rows) => alive && setEntries(rows));
    return () => {
      alive = false;
    };
  }, []);
  return {
    entries,
    label: (code: unknown, kind?: FinanceCatalogKind) => catalogLabel(entries, code, kind),
    options: (kind: FinanceCatalogKind, fallback: string[], current?: string) => catalogOptions(entries, kind, fallback, current),
  };
}
