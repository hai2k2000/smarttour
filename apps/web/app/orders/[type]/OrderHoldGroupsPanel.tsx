'use client';

import { createContext, useContext, useMemo, useState } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { Mail, Printer } from 'lucide-react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';
import { usePermissions } from '../../usePermissions';
import { CustomerPicker, type CustomerOption } from './OrderPickers';
import { approverLabel, useFinanceApprovers } from '../../finance/financeApprovers';
import { useFinanceCatalog } from '../../finance/financeCatalog';
import { printOrderTourDocument, type OrderTourDocumentsModel } from './order-tour-documents';
import OrderEmailDialog from './OrderEmailDialog';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

export type HoldGroup = {
  id: string;
  code: string;
  customerId?: string | null;
  customer?: { id: string; fullName: string; phone?: string | null } | null;
  agencyName?: string | null;
  contactName: string;
  contactPhone?: string | null;
  contactEmail?: string | null;
  adultQty: number;
  childQty: number;
  infantQty: number;
  adultPrice: string | number;
  childPrice: string | number;
  infantPrice: string | number;
  surcharge: string | number;
  discount: string | number;
  amount: string | number;
  depositRequired: string | number;
  paidAmount?: string | number;
  holdUntil?: string | null;
  depositDeadline?: string | null;
  status: 'HOLDING' | 'DEPOSITED' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
  salesOwner?: string | null;
  note?: string | null;
};

export type HoldGroupOrder = {
  id: string;
  type: string;
  systemCode: string;
  tourCode?: string | null;
  name?: string | null;
  branch?: string | null;
  department?: string | null;
  seatTotal?: number | null;
  seatHeld?: number | null;
  seatSold?: number | null;
  allowOverbooking?: boolean | null;
  publicPrice?: string | number | null;
  holdGroups?: HoldGroup[];
};

type Draft = {
  id?: string;
  customerId: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  agencyName: string;
  adultQty: string;
  childQty: string;
  infantQty: string;
  adultPrice: string;
  childPrice: string;
  infantPrice: string;
  surcharge: string;
  discount: string;
  depositRequired: string;
  holdUntil: string;
  depositDeadline: string;
  salesOwner: string;
  note: string;
};

const statusLabels: Record<HoldGroup['status'], string> = {
  HOLDING: 'Giữ chỗ',
  DEPOSITED: 'Đã cọc',
  CONFIRMED: 'Xác nhận',
  CANCELLED: 'Đã hủy',
  EXPIRED: 'Hết hạn',
};

const num = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const money = (value: unknown) => num(value).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const pax = (group: Pick<HoldGroup, 'adultQty' | 'childQty' | 'infantQty'>) => group.adultQty + group.childQty + group.infantQty;
const localInput = (value?: string | null) => {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  const offset = parsed.getTimezoneOffset() * 60000;
  return new Date(parsed.getTime() - offset).toISOString().slice(0, 16);
};
const toIso = (value: string) => (value ? new Date(value).toISOString() : undefined);
const shortDate = (value?: string | null) => (value ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '-');

function emptyDraft(order: HoldGroupOrder): Draft {
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  return {
    customerId: '', contactName: '', contactPhone: '', contactEmail: '', agencyName: '',
    adultQty: '1', childQty: '0', infantQty: '0',
    adultPrice: order.publicPrice != null ? String(num(order.publicPrice)) : '0', childPrice: '0', infantPrice: '0',
    surcharge: '0', discount: '0', depositRequired: '0',
    holdUntil: localInput(tomorrow), depositDeadline: '', salesOwner: '', note: '',
  };
}

function draftFromGroup(group: HoldGroup): Draft {
  return {
    id: group.id,
    customerId: group.customerId || '',
    contactName: group.contactName,
    contactPhone: group.contactPhone || '',
    contactEmail: group.contactEmail || '',
    agencyName: group.agencyName || '',
    adultQty: String(group.adultQty), childQty: String(group.childQty), infantQty: String(group.infantQty),
    adultPrice: String(num(group.adultPrice)), childPrice: String(num(group.childPrice)), infantPrice: String(num(group.infantPrice)),
    surcharge: String(num(group.surcharge)), discount: String(num(group.discount)), depositRequired: String(num(group.depositRequired)),
    holdUntil: localInput(group.holdUntil), depositDeadline: localInput(group.depositDeadline),
    salesOwner: group.salesOwner || '', note: group.note || '',
  };
}

function draftAmount(draft: Draft) {
  return Math.max(0, num(draft.adultQty) * num(draft.adultPrice) + num(draft.childQty) * num(draft.childPrice) + num(draft.infantQty) * num(draft.infantPrice) + num(draft.surcharge) - num(draft.discount));
}

async function apiError(response: Response) {
  const data = await response.json().catch(() => null) as { message?: string | string[] } | null;
  const message = Array.isArray(data?.message) ? data.message.join('; ') : data?.message;
  return message || `HTTP ${response.status}`;
}

/**
 * FIT departure hold groups (TourKit "nhóm giữ chỗ"). Seats held/sold and group revenue are computed by the API;
 * after each change the parent receives the refreshed order.
 */
type TransferOption = { id: string; systemCode: string; name?: string | null; startDate?: string | null; seatTotal?: number | null; seatHeld?: number | null; seatSold?: number | null; status?: string | null };

export default function OrderHoldGroupsPanel({ order, typePath, onChanged, onReload }: { order: HoldGroupOrder; typePath: string; onChanged(order: HoldGroupOrder & Record<string, unknown>): void; onReload?(): void | Promise<void> }) {
  const { can } = usePermissions();
  const canManage = can('order.manage');
  const canCreateCustomer = can('customer.manage');
  const [draft, setDraft] = useState<Draft | null>(null);
  const canCreateReceipt = can('finance.receipt.create');
  const canPrint = can('order.view') && can('order.export');
  const receiptApprovers = useFinanceApprovers('receipts', canCreateReceipt);
  const financeCatalog = useFinanceCatalog();
  const [receiptFor, setReceiptFor] = useState<{ group: HoldGroup; amount: string; paymentMethod: string; paymentDate: string; approverId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [emailGroup, setEmailGroup] = useState<HoldGroup | null>(null);
  const [transferFor, setTransferFor] = useState<{ group: HoldGroup; targetId: string; options: TransferOption[] | null } | null>(null);
  const [cancelFor, setCancelFor] = useState<{ group: HoldGroup; reason: string; refund: boolean; amount: string; approverId: string } | null>(null);
  const canCreatePayment = can('finance.payment.create');
  const paymentApprovers = useFinanceApprovers('payments', canCreatePayment && Boolean(cancelFor));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const groups = order.holdGroups || [];
  const seatTotal = num(order.seatTotal);
  const seatHeld = num(order.seatHeld);
  const seatSold = num(order.seatSold);
  const seatsLeft = seatTotal > 0 ? Math.max(0, seatTotal - seatHeld - seatSold) : null;
  const activeRevenue = useMemo(() => groups.filter((group) => ['HOLDING', 'DEPOSITED', 'CONFIRMED'].includes(group.status)).reduce((sum, group) => sum + num(group.amount), 0), [groups]);

  async function printConfirmation(group: HoldGroup) {
    setError('');
    setNotice('');
    const popup = window.open('', '_blank');
    if (!popup) {
      setError('Không mở được cửa sổ In / PDF. Cho phép cửa sổ bật lên cho trang này rồi thử lại.');
      return;
    }
    popup.opener = null;
    popup.document.write('<!doctype html><html lang="vi"><body><p>Đang tải dữ liệu đã lưu...</p></body></html>');
    try {
      const response = await authFetch(`${API_URL}/api/orders/${typePath}/${order.id}/tour-documents`, { cache: 'no-store', headers: authHeaders() });
      if (!response.ok) throw new Error(await apiError(response));
      const model = (await response.json()) as OrderTourDocumentsModel;
      printOrderTourDocument(popup, model, 'hold-confirmation', { holdGroupId: group.id });
      setNotice(`Đã mở xác nhận giữ chỗ nhóm ${group.code}.`);
    } catch (caught) {
      try {
        popup.close();
      } catch {
        // popup may already be closed
      }
      setError(caught instanceof Error && caught.message ? `Không tải được xác nhận giữ chỗ: ${caught.message}` : 'Không tải được xác nhận giữ chỗ.');
    }
  }

  async function openTransfer(group: HoldGroup) {
    setError('');
    setNotice('');
    setTransferFor({ group, targetId: '', options: null });
    try {
      const response = await authFetch(`${API_URL}/api/orders/${typePath}?take=200`, { cache: 'no-store', headers: authHeaders() });
      if (!response.ok) throw new Error(await apiError(response));
      const data = (await response.json()) as TransferOption[] | { rows?: TransferOption[]; items?: TransferOption[] };
      const rows = Array.isArray(data) ? data : data.rows || data.items || [];
      const options = rows.filter((row) => row.id !== order.id && !['CANCELLED', 'COMPLETED', 'SETTLED'].includes(String(row.status || '')));
      setTransferFor((current) => current && current.group.id === group.id ? { ...current, options } : current);
    } catch (caught) {
      setTransferFor(null);
      setError(caught instanceof Error ? `Không tải được danh sách tour: ${caught.message}` : 'Không tải được danh sách tour.');
    }
  }

  async function submitTransfer() {
    if (!transferFor?.targetId || busy) return;
    const { group, targetId } = transferFor;
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${API_URL}/api/orders/${typePath}/${order.id}/hold-groups/${group.id}/transfer`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ targetOrderId: targetId }) });
      if (!response.ok) throw new Error(await apiError(response));
      const result = (await response.json()) as HoldGroupOrder & { transfer?: { code: string; members: number; paid: number; targetSystemCode: string } };
      setTransferFor(null);
      onChanged(result as HoldGroupOrder & Record<string, unknown>);
      const moved = result.transfer;
      setNotice(moved ? `Đã chuyển nhóm ${group.code} sang ${moved.targetSystemCode} (mã nhóm ${moved.code}, ${moved.members} thành viên${moved.paid ? `, ${money(moved.paid)} đã thu đi theo nhóm` : ''}).` : `Đã chuyển nhóm ${group.code}.`);
      await onReload?.();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không chuyển được nhóm.');
    } finally {
      setBusy(false);
    }
  }

  async function submitCancel() {
    if (!cancelFor || busy) return;
    const { group, reason, refund, approverId } = cancelFor;
    const refundAmount = Number(cancelFor.amount);
    if (refund && (!Number.isFinite(refundAmount) || refundAmount <= 0 || refundAmount > num(group.paidAmount) + 0.005)) {
      setError(`Số tiền hoàn phải lớn hơn 0 và không quá số đã thu (${money(group.paidAmount)}).`);
      return;
    }
    const cancelled = await send(`/${group.id}/status`, 'POST', { status: 'CANCELLED', reason: reason.trim() || undefined }, `Đã hủy nhóm ${group.code}, trả ${pax(group)} chỗ.`);
    if (!cancelled) return;
    setCancelFor(null);
    if (!refund) return;
    try {
      const response = await authFetch(`${API_URL}/api/finance/payments`, {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          voucherName: `Hoàn tiền nhóm ${group.code} - ${order.systemCode}`,
          voucherType: 'CUSTOMER_REFUND',
          paymentMethod: 'BANK_TRANSFER',
          orderId: order.id,
          tourCode: order.tourCode || undefined,
          receiverName: group.contactName,
          receiverPhone: group.contactPhone || group.customer?.phone || undefined,
          receiverEmail: group.contactEmail || undefined,
          reason: reason.trim() ? `Hủy nhóm ${group.code}: ${reason.trim()}` : `Hủy nhóm ${group.code}`,
          totalAmount: refundAmount,
          paymentAmount: refundAmount,
          approverId: approverId || undefined,
          branch: order.branch || undefined,
          department: order.department || undefined,
        }),
      });
      if (!response.ok) throw new Error(await apiError(response));
      setNotice(`Đã hủy nhóm ${group.code} và tạo phiếu chi hoàn tiền nháp ${money(refundAmount)} trong Tài chính.`);
    } catch (caught) {
      setError(caught instanceof Error ? `Đã hủy nhóm nhưng chưa tạo được phiếu hoàn tiền: ${caught.message}` : 'Đã hủy nhóm nhưng chưa tạo được phiếu hoàn tiền.');
    }
  }

  async function send(path: string, method: 'POST' | 'PUT', body: unknown, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await authFetch(`${API_URL}/api/orders/${typePath}/${order.id}/hold-groups${path}`, { method, headers: authJsonHeaders(), body: JSON.stringify(body) });
      if (!response.ok) throw new Error(await apiError(response));
      onChanged(await response.json());
      setNotice(success);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không lưu được nhóm giữ chỗ.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!draft) return;
    if (draft.contactName.trim().length < 2) {
      setError('Nhập tên người đại diện nhóm.');
      return;
    }
    const body = {
      customerId: draft.customerId || '',
      contactName: draft.contactName.trim(),
      contactPhone: draft.contactPhone,
      contactEmail: draft.contactEmail || undefined,
      agencyName: draft.agencyName,
      adultQty: num(draft.adultQty), childQty: num(draft.childQty), infantQty: num(draft.infantQty),
      adultPrice: num(draft.adultPrice), childPrice: num(draft.childPrice), infantPrice: num(draft.infantPrice),
      surcharge: num(draft.surcharge), discount: num(draft.discount), depositRequired: num(draft.depositRequired),
      holdUntil: toIso(draft.holdUntil), depositDeadline: toIso(draft.depositDeadline),
      salesOwner: draft.salesOwner, note: draft.note,
    };
    const ok = draft.id
      ? await send(`/${draft.id}`, 'PUT', body, 'Đã cập nhật nhóm giữ chỗ.')
      : await send('', 'POST', body, 'Đã thêm nhóm giữ chỗ.');
    if (ok) setDraft(null);
  }

  function setStatus(group: HoldGroup, status: HoldGroup['status']) {
    if (status === 'CANCELLED') {
      const paid = num(group.paidAmount);
      setError('');
      setCancelFor({ group, reason: '', refund: paid > 0 && canCreatePayment, amount: paid > 0 ? String(paid) : '', approverId: '' });
      return;
    }
    if (status === 'HOLDING') {
      const tomorrow = localInput(new Date(Date.now() + 24 * 3600 * 1000).toISOString()).replace('T', ' ');
      const value = window.prompt(`Hạn giữ chỗ mới cho nhóm ${group.code} (YYYY-MM-DD HH:mm)`, tomorrow);
      if (!value) return;
      void send(`/${group.id}/status`, 'POST', { status, holdUntil: toIso(value.replace(' ', 'T')) }, `Đã giữ lại nhóm ${group.code}.`);
      return;
    }
    void send(`/${group.id}/status`, 'POST', { status }, `Nhóm ${group.code}: ${statusLabels[status]}.`);
  }

  function openReceipt(group: HoldGroup) {
    const paid = num(group.paidAmount);
    const deposit = num(group.depositRequired);
    // Suggest the deposit while the group is only holding, otherwise what is left to collect.
    const suggested = group.status === 'HOLDING' && deposit > paid ? deposit - paid : Math.max(0, num(group.amount) - paid);
    setError('');
    setNotice('');
    setReceiptFor({ group, amount: suggested > 0 ? String(suggested) : '', paymentMethod: 'BANK_TRANSFER', paymentDate: new Date().toISOString().slice(0, 10), approverId: '' });
  }

  async function createReceipt() {
    if (!receiptFor) return;
    const { group } = receiptFor;
    const amount = num(receiptFor.amount);
    const remaining = Math.max(0, num(group.amount) - num(group.paidAmount));
    if (amount <= 0) { setError('Số tiền thu phải lớn hơn 0.'); return; }
    if (amount > remaining + 0.005) { setError(`Số tiền thu vượt số còn thu của nhóm (${money(remaining)}).`); return; }
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${API_URL}/api/finance/receipts`, {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          receiptName: `Thu ${order.systemCode} - nhóm ${group.code} ${group.contactName}`,
          receiptType: group.status === 'HOLDING' ? 'DEPOSIT' : 'TOUR_PAYMENT',
          paymentMethod: receiptFor.paymentMethod,
          paymentDate: receiptFor.paymentDate || undefined,
          customerId: group.customerId || undefined,
          payerName: group.contactName,
          payerPhone: group.contactPhone || undefined,
          payerEmail: group.contactEmail || undefined,
          totalAmount: num(group.amount),
          paidBefore: num(group.paidAmount),
          receiptAmount: amount,
          approverId: receiptFor.approverId || undefined,
          branch: order.branch || undefined,
          department: order.department || undefined,
          orders: [{ orderId: order.id, orderCode: order.systemCode, tourCode: order.tourCode || undefined, tourName: order.name || undefined, amount, holdGroupId: group.id }],
          source: 'ORDER',
        }),
      });
      if (!response.ok) throw new Error(await apiError(response));
      const created = await response.json().catch(() => ({}));
      setReceiptFor(null);
      if (created?.approvalStatus === 'APPROVED') {
        setNotice(`Đã tạo và tự động duyệt phiếu thu cho nhóm ${group.code}.`);
        await onReload?.();
      } else {
        setNotice(`Đã tạo phiếu thu nháp cho nhóm ${group.code}. Khi phiếu được duyệt, nhóm tự chuyển sang Đã cọc hoặc Xác nhận.`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tạo được phiếu thu.');
    } finally {
      setBusy(false);
    }
  }

  function pickCustomer(customer: CustomerOption | null) {
    setDraft((current) => current && (customer
      ? { ...current, customerId: customer.id, contactName: customer.fullName, contactPhone: customer.phone || current.contactPhone, contactEmail: customer.email || current.contactEmail }
      : { ...current, customerId: '' }));
  }

  const field = (key: keyof Draft, label: string, type = 'text') => (
    <label>{label}<input type={type} min={type === 'number' ? 0 : undefined} value={draft?.[key] ?? ''} onChange={(event) => setDraft((current) => current && { ...current, [key]: event.target.value })} /></label>
  );

  return (
    <section className="orderHoldGroups">
      <header className="orderHoldGroupsHeader">
        <div>
          <h2>Nhóm giữ chỗ</h2>
          <span>Mỗi nhóm khách hoặc đại lý giữ chỗ, đặt cọc và thanh toán riêng. Số chỗ và phần thu của nhóm tự cộng vào đơn.</span>
        </div>
        {canManage ? <button type="button" disabled={busy} onClick={() => { setError(''); setNotice(''); setDraft(emptyDraft(order)); }}>Thêm nhóm giữ chỗ</button> : null}
      </header>
      <div className="orderHoldGroupsMetrics">
        <span>Tổng chỗ <strong>{seatTotal || 'Không giới hạn'}</strong></span>
        <span>Đang giữ <strong>{seatHeld}</strong></span>
        <span>Đã bán <strong>{seatSold}</strong></span>
        <span>Còn chỗ <strong>{seatsLeft ?? '-'}</strong></span>
        <span>Thu từ nhóm <strong>{money(activeRevenue)}</strong></span>
      </div>
      {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
      {notice ? <p className="orderFinanceNotice" role="status">{notice}</p> : null}
      {groups.length ? (
        <div className="orderFinanceTableWrap">
          <table className="orderFinanceTable">
            <thead><tr><th>Nhóm</th><th>Đại diện</th><th>Khách (NL/TE/EB)</th><th>Thành tiền</th><th>Đã thu</th><th>Hạn giữ</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.id} className={group.status === 'CANCELLED' || group.status === 'EXPIRED' ? 'orderHoldGroupInactive' : undefined}>
                  <td><strong>{group.code}</strong>{group.agencyName ? <span>{group.agencyName}</span> : null}</td>
                  <td>{group.contactName}<span>{group.contactPhone || group.customer?.phone || ''}</span></td>
                  <td>{pax(group)} ({group.adultQty}/{group.childQty}/{group.infantQty})</td>
                  <td>{money(group.amount)}{num(group.depositRequired) > 0 ? <span>Cọc {money(group.depositRequired)}</span> : null}</td>
                  <td>{money(group.paidAmount)}{num(group.amount) - num(group.paidAmount) > 0 && !['CANCELLED', 'EXPIRED'].includes(group.status) ? <span>Còn {money(num(group.amount) - num(group.paidAmount))}</span> : null}</td>
                  <td>{group.status === 'HOLDING' ? shortDate(group.holdUntil) : '-'}</td>
                  <td><span className={`statusPill status-${group.status.toLowerCase()}`}>{statusLabels[group.status]}</span></td>
                  <td className="orderHoldGroupActions">
                    {canManage && !['CANCELLED', 'EXPIRED'].includes(group.status) ? <button type="button" className="secondaryButton" disabled={busy} onClick={() => { setError(''); setDraft(draftFromGroup(group)); }}>Sửa</button> : null}
                    {canPrint && group.status !== 'CANCELLED' ? <button type="button" className="secondaryButton" disabled={busy} title={`In xác nhận giữ chỗ nhóm ${group.code}`} aria-label={`In xác nhận giữ chỗ nhóm ${group.code}`} onClick={() => void printConfirmation(group)}><Printer size={15} /></button> : null}
                    {canPrint && ['HOLDING', 'DEPOSITED', 'CONFIRMED'].includes(group.status) ? <button type="button" className="secondaryButton" disabled={busy} title={`Gửi email xác nhận giữ chỗ nhóm ${group.code}`} aria-label={`Gửi email xác nhận giữ chỗ nhóm ${group.code}`} onClick={() => { setError(''); setNotice(''); setEmailGroup(group); }}><Mail size={15} /></button> : null}
                    {canCreateReceipt && !['CANCELLED', 'EXPIRED'].includes(group.status) && num(group.amount) > num(group.paidAmount) ? <button type="button" disabled={busy} onClick={() => openReceipt(group)}>Thu tiền</button> : null}
                    {canManage && group.status === 'HOLDING' ? <button type="button" className="secondaryButton" disabled={busy} onClick={() => setStatus(group, 'DEPOSITED')}>Đã cọc</button> : null}
                    {canManage && ['HOLDING', 'DEPOSITED'].includes(group.status) ? <button type="button" className="secondaryButton" disabled={busy} onClick={() => setStatus(group, 'CONFIRMED')}>Xác nhận</button> : null}
                    {canManage && group.status === 'EXPIRED' ? <button type="button" className="secondaryButton" disabled={busy} onClick={() => setStatus(group, 'HOLDING')}>Giữ lại</button> : null}
                    {canManage && ['HOLDING', 'DEPOSITED', 'CONFIRMED'].includes(group.status) ? <button type="button" className="secondaryButton" disabled={busy} onClick={() => void openTransfer(group)}>Chuyển tour</button> : null}
                    {canManage && !['CANCELLED', 'EXPIRED'].includes(group.status) ? <button type="button" className="dangerButton" disabled={busy} onClick={() => setStatus(group, 'CANCELLED')}>Hủy</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="orderFinanceHistoryState">Chưa có nhóm giữ chỗ. Thêm nhóm khi khách hoặc đại lý đặt chỗ vào tour này.</div>}

      {emailGroup ? <OrderEmailDialog apiBase={API_URL} typePath={typePath} orderId={order.id} kind="hold-confirmation" label="Xác nhận giữ chỗ" holdGroupId={emailGroup.id} onClose={() => setEmailGroup(null)} onSent={setNotice} /> : null}

      {transferFor ? (
        <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Chuyển nhóm sang tour khác">
          <div className="modalPanel orderFinanceDraftModal">
            <header><div><h2>Chuyển nhóm {transferFor.group.code} sang tour khác</h2><span>{transferFor.group.contactName} · {pax(transferFor.group)} khách · đã thu {money(transferFor.group.paidAmount)}</span></div><button type="button" className="secondaryButton" onClick={() => setTransferFor(null)}>Đóng</button></header>
            {transferFor.options === null ? <p className="orderHoldGroupTotal">Đang tải danh sách tour...</p> : (
              <div className="orderFinanceDraftGrid">
                <label>Tour nhận nhóm<select value={transferFor.targetId} onChange={(event) => setTransferFor((current) => current && { ...current, targetId: event.target.value })}>
                  <option value="">Chọn tour FIT</option>
                  {transferFor.options.map((option) => {
                    const left = num(option.seatTotal) > 0 ? num(option.seatTotal) - num(option.seatHeld) - num(option.seatSold) : null;
                    return <option key={option.id} value={option.id}>{option.systemCode} · {option.name || ''}{option.startDate ? ` · ${new Date(option.startDate).toLocaleDateString('vi-VN')}` : ''}{left != null ? ` · còn ${left} chỗ` : ''}</option>;
                  })}
                </select></label>
              </div>
            )}
            <p className="orderHoldGroupTotal">Thành viên của nhóm và các phiếu thu đã duyệt đi theo nhóm sang tour mới. Nhóm còn phiếu thu chưa duyệt thì phải duyệt hoặc hủy phiếu trước.</p>
            {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
            <div className="modalActions"><button type="button" className="secondaryButton" onClick={() => setTransferFor(null)}>Bỏ qua</button><button type="button" disabled={busy || !transferFor.targetId} onClick={submitTransfer}>{busy ? 'Đang chuyển...' : 'Chuyển nhóm'}</button></div>
          </div>
        </div>
      ) : null}

      {cancelFor ? (
        <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Hủy nhóm giữ chỗ">
          <div className="modalPanel orderFinanceDraftModal">
            <header><div><h2>Hủy nhóm {cancelFor.group.code}</h2><span>{cancelFor.group.contactName} · trả {pax(cancelFor.group)} chỗ · đã thu {money(cancelFor.group.paidAmount)}</span></div><button type="button" className="secondaryButton" onClick={() => setCancelFor(null)}>Đóng</button></header>
            <div className="orderFinanceDraftGrid">
              <label>Lý do hủy<input type="text" value={cancelFor.reason} onChange={(event) => setCancelFor((current) => current && { ...current, reason: event.target.value })} /></label>
              {num(cancelFor.group.paidAmount) > 0 && canCreatePayment ? (
                <>
                  <label className="orderHoldGroupCheck"><input type="checkbox" checked={cancelFor.refund} onChange={(event) => setCancelFor((current) => current && { ...current, refund: event.target.checked })} /> Tạo phiếu chi hoàn tiền nháp</label>
                  {cancelFor.refund ? <label>Số tiền hoàn<input type="number" min="0" value={cancelFor.amount} onChange={(event) => setCancelFor((current) => current && { ...current, amount: event.target.value })} /></label> : null}
                  {cancelFor.refund ? <label>Người duyệt<select value={cancelFor.approverId} onChange={(event) => setCancelFor((current) => current && { ...current, approverId: event.target.value })}><option value="">Ai có quyền duyệt cũng được</option>{paymentApprovers.map((approver) => <option key={approver.id} value={approver.id}>{approverLabel(approver)}</option>)}</select></label> : null}
                </>
              ) : null}
            </div>
            {num(cancelFor.group.paidAmount) > 0 ? <p className="orderHoldGroupTotal">Phiếu hoàn tiền là phiếu chi loại "Hoàn tiền khách hàng" ở trạng thái nháp, gắn với đơn này; kế toán duyệt rồi mới chi.</p> : null}
            {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
            <div className="modalActions"><button type="button" className="secondaryButton" onClick={() => setCancelFor(null)}>Bỏ qua</button><button type="button" className="dangerButton" disabled={busy} onClick={submitCancel}>{busy ? 'Đang hủy...' : 'Hủy nhóm'}</button></div>
          </div>
        </div>
      ) : null}

      {receiptFor ? (
        <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Thu tiền nhóm giữ chỗ">
          <div className="modalPanel orderFinanceDraftModal">
            <header><div><h2>Thu tiền nhóm {receiptFor.group.code}</h2><span>{receiptFor.group.contactName} · thành tiền {money(receiptFor.group.amount)} · đã thu {money(receiptFor.group.paidAmount)}</span></div><button type="button" className="secondaryButton" onClick={() => setReceiptFor(null)}>Đóng</button></header>
            <div className="orderFinanceDraftGrid">
              <label>Số tiền<input type="number" min="0" value={receiptFor.amount} onChange={(event) => setReceiptFor((current) => current && { ...current, amount: event.target.value })} /></label>
              <label>Phương thức<select value={receiptFor.paymentMethod} onChange={(event) => setReceiptFor((current) => current && { ...current, paymentMethod: event.target.value })}>{financeCatalog.options('PAYMENT_METHOD', ['BANK_TRANSFER', 'CASH', 'CARD', 'QR', 'OTHER']).map((method) => <option key={method.code} value={method.code}>{method.label}</option>)}</select></label>
              <label>Ngày thu<input type="date" value={receiptFor.paymentDate} onChange={(event) => setReceiptFor((current) => current && { ...current, paymentDate: event.target.value })} /></label>
              <label>Người duyệt<select value={receiptFor.approverId} onChange={(event) => setReceiptFor((current) => current && { ...current, approverId: event.target.value })}><option value="">Ai có quyền duyệt cũng được</option>{receiptApprovers.map((approver) => <option key={approver.id} value={approver.id}>{approverLabel(approver)}</option>)}</select></label>
            </div>
            <p className="orderHoldGroupTotal">Phiếu được tạo ở trạng thái nháp. Khi kế toán duyệt, nhóm tự chuyển sang Đã cọc (đủ tiền cọc) hoặc Xác nhận (đủ tiền).</p>
            {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
            <div className="modalActions"><button type="button" className="secondaryButton" onClick={() => setReceiptFor(null)}>Bỏ qua</button><button type="button" disabled={busy} onClick={createReceipt}>{busy ? 'Đang tạo...' : 'Tạo phiếu thu nháp'}</button></div>
          </div>
        </div>
      ) : null}

      {draft ? (
        <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Nhóm giữ chỗ">
          <div className="modalPanel orderFinanceDraftModal orderHoldGroupModal">
            <header><div><h2>{draft.id ? 'Sửa nhóm giữ chỗ' : 'Thêm nhóm giữ chỗ'}</h2><span>Đơn {order.systemCode}{seatsLeft != null ? ` · còn ${seatsLeft} chỗ` : ''}</span></div><button type="button" className="secondaryButton" onClick={() => setDraft(null)}>Đóng</button></header>
            <CustomerPicker
              customerId={draft.customerId}
              fields={{ customerName: draft.contactName, customerPhone: draft.contactPhone, customerEmail: draft.contactEmail, customerAddress: '' }}
              canCreate={canCreateCustomer}
              onPick={pickCustomer}
              onMessage={(message) => setNotice(message)}
            />
            <div className="orderFinanceDraftGrid">
              {field('contactName', 'Người đại diện')}
              {field('contactPhone', 'Số điện thoại')}
              {field('contactEmail', 'Email', 'email')}
              {field('agencyName', 'Đại lý / CTV')}
              {field('adultQty', 'Người lớn', 'number')}
              {field('adultPrice', 'Giá người lớn', 'number')}
              {field('childQty', 'Trẻ em', 'number')}
              {field('childPrice', 'Giá trẻ em', 'number')}
              {field('infantQty', 'Em bé', 'number')}
              {field('infantPrice', 'Giá em bé', 'number')}
              {field('surcharge', 'Phụ thu', 'number')}
              {field('discount', 'Giảm giá', 'number')}
              {field('holdUntil', 'Hạn giữ chỗ', 'datetime-local')}
              {field('depositRequired', 'Tiền cọc yêu cầu', 'number')}
              {field('depositDeadline', 'Hạn đặt cọc', 'datetime-local')}
              {field('salesOwner', 'Người bán')}
            </div>
            <label className="orderHoldGroupNote">Ghi chú<textarea rows={2} value={draft.note} onChange={(event) => setDraft((current) => current && { ...current, note: event.target.value })} /></label>
            <p className="orderHoldGroupTotal">Thành tiền nhóm: <strong>{money(draftAmount(draft))}</strong> · {num(draft.adultQty) + num(draft.childQty) + num(draft.infantQty)} khách</p>
            {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
            <div className="modalActions"><button type="button" className="secondaryButton" onClick={() => setDraft(null)}>Bỏ qua</button><button type="button" disabled={busy} onClick={saveDraft}>{busy ? 'Đang lưu...' : draft.id ? 'Lưu nhóm' : 'Thêm nhóm'}</button></div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** Hold groups of the open FIT order, for the member rows' "Nhóm" column. */
export const HoldGroupOptionsContext = createContext<HoldGroup[]>([]);

export function HoldGroupSelect({ registration }: { registration: UseFormRegisterReturn }) {
  const groups = useContext(HoldGroupOptionsContext);
  return (
    <select {...registration}>
      <option value="">-</option>
      {groups.filter((group) => group.status !== 'CANCELLED').map((group) => <option key={group.id} value={group.id}>{group.code} - {group.contactName}</option>)}
    </select>
  );
}
