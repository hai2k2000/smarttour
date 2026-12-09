'use client';
import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch, authJsonHeaders } from '../authFetch';
import MemberIdScanner from '../orders/[type]/MemberIdScanner';
import type { ScannedMember } from '../orders/[type]/member-id-scan';

export type IdentityPapers = {
  identityNumber: string;
  identityIssuedDate: string;
  identityIssuedPlace: string;
  passportNumber: string;
  passportIssuedDate: string;
  passportExpiryDate: string;
  follower: string;
};

export const blankIdentityPapers = (): IdentityPapers => ({ identityNumber: '', identityIssuedDate: '', identityIssuedPlace: '', passportNumber: '', passportIssuedDate: '', passportExpiryDate: '', follower: '' });

const dateOnly = (value: unknown) => (typeof value === 'string' ? value.slice(0, 10) : '');

export function identityPapersFrom(row: Partial<Record<keyof IdentityPapers, string | null>>): IdentityPapers {
  return {
    identityNumber: row.identityNumber ?? '',
    identityIssuedDate: dateOnly(row.identityIssuedDate),
    identityIssuedPlace: row.identityIssuedPlace ?? '',
    passportNumber: row.passportNumber ?? '',
    passportIssuedDate: dateOnly(row.passportIssuedDate),
    passportExpiryDate: dateOnly(row.passportExpiryDate),
    follower: row.follower ?? '',
  };
}

/** Fill papers from one scanned CCCD QR / passport MRZ. */
export function papersFromScan(current: IdentityPapers, scanned: ScannedMember): IdentityPapers {
  if (scanned.source === 'MRZ_PASSPORT') return { ...current, passportNumber: scanned.identityNumber, passportExpiryDate: scanned.expiryDate || current.passportExpiryDate };
  return { ...current, identityNumber: scanned.identityNumber, identityIssuedDate: scanned.issuedDate || current.identityIssuedDate };
}

/** Passport expiring within 6 months (or already expired): most countries refuse entry. */
export function passportWarning(expiry: string, now = new Date()) {
  if (!expiry) return '';
  const date = new Date(`${expiry}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  if (date < now) return 'Hộ chiếu đã hết hạn.';
  const limit = new Date(now);
  limit.setMonth(limit.getMonth() + 6);
  return date < limit ? 'Hộ chiếu còn dưới 6 tháng.' : '';
}

/** CCCD / passport inputs with a quick scan (TourKit: quét nhanh CCCD / hộ chiếu). */
export function IdentityFields({ value, onChange, onScanned, disabled = false }: { value: IdentityPapers; onChange: (next: IdentityPapers) => void; onScanned?: (scanned: ScannedMember) => void; disabled?: boolean }) {
  const set = (key: keyof IdentityPapers, next: string) => onChange({ ...value, [key]: next });
  const warning = passportWarning(value.passportExpiryDate);
  return <>
    {!disabled ? <MemberIdScanner single onAdd={(members) => { const first = members[0]; if (!first) return; onChange(papersFromScan(value, first)); onScanned?.(first); }} /> : null}
    <div className="customerFormGrid">
      <label>Số CCCD<input disabled={disabled} inputMode="numeric" maxLength={40} value={value.identityNumber} onChange={(event) => set('identityNumber', event.target.value)} /></label>
      <label>Ngày cấp CCCD<input disabled={disabled} type="date" value={value.identityIssuedDate} onChange={(event) => set('identityIssuedDate', event.target.value)} /></label>
      <label>Nơi cấp CCCD<input disabled={disabled} maxLength={180} value={value.identityIssuedPlace} onChange={(event) => set('identityIssuedPlace', event.target.value)} /></label>
      <label>Số hộ chiếu<input disabled={disabled} maxLength={40} value={value.passportNumber} onChange={(event) => set('passportNumber', event.target.value.toUpperCase())} /></label>
      <label>Ngày cấp hộ chiếu<input disabled={disabled} type="date" value={value.passportIssuedDate} onChange={(event) => set('passportIssuedDate', event.target.value)} /></label>
      <label>Ngày hết hạn hộ chiếu<input disabled={disabled} type="date" aria-invalid={Boolean(warning)} value={value.passportExpiryDate} onChange={(event) => set('passportExpiryDate', event.target.value)} />{warning ? <span className="formErrors" role="alert">{warning}</span> : null}</label>
      <label>Người theo dõi<input disabled={disabled} maxLength={180} value={value.follower} onChange={(event) => set('follower', event.target.value)} /></label>
    </div>
  </>;
}

/** Editable papers block on the customer detail panel. */
export function CustomerIdentityPanel({ customerId, initial, apiUrl, canManage, onSaved }: { customerId: string; initial: IdentityPapers; apiUrl: string; canManage: boolean; onSaved: (message: string, ok: boolean) => void }) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(initial), [customerId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    setSaving(true);
    try {
      const response = await authFetch(`${apiUrl}/api/customers/${customerId}`, { method: 'PUT', headers: authJsonHeaders(), body: JSON.stringify(value) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(Array.isArray(data?.message) ? data.message.join('; ') : data?.message || 'Không lưu được giấy tờ');
      setValue(identityPapersFrom(data));
      onSaved('Đã lưu giấy tờ khách hàng', true);
    } catch (error) {
      onSaved(error instanceof Error ? error.message : 'Không lưu được giấy tờ', false);
    } finally {
      setSaving(false);
    }
  }
  return <section className="customerFormSection">
    <h3>Giấy tờ tùy thân</h3>
    <IdentityFields value={value} onChange={setValue} disabled={!canManage} />
    {canManage ? <div className="modalActions"><button type="button" disabled={saving} onClick={() => void save()}><Save size={14} /> Lưu giấy tờ</button></div> : null}
  </section>;
}
