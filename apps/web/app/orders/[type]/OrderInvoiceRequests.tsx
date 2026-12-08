'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';
import { viStatus } from '../../i18n';
import { usePermissions } from '../../usePermissions';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

type SalesLine = { serviceType?: string | null; description?: string | null; quantity?: string | number | null; serviceCount?: string | number | null; unitPrice?: string | number | null; vat?: string | number | null };
export type InvoiceRequestOrder = {
  id: string;
  systemCode: string;
  tourCode?: string | null;
  name: string;
  startDate?: string | null;
  endDate?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  customer?: { taxCode?: string | null; companyName?: string | null; companyAddress?: string | null; email?: string | null } | null;
  salesItems?: SalesLine[];
};
type InvoiceRow = { id: string; invoiceCode: string; invoiceNumber?: string | null; companyName?: string | null; totalAfterTax: string | number; approvalStatus: string; createdAt?: string };
type ItemDraft = { itemName: string; quantity: string; unitPrice: string; taxRate: string };
type Draft = { companyName: string; taxCode: string; companyAddress: string; customerEmail: string; note: string; items: ItemDraft[] };

const num = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const money = (value: unknown) => num(value).toLocaleString('vi-VN', { maximumFractionDigits: 0 });

/** Invoice lines suggested from the order's sales lines: quantity x times, unit price and VAT rate. */
export function invoiceItemsFromSales(lines: SalesLine[] | undefined): ItemDraft[] {
  return (lines ?? [])
    .filter((line) => num(line.unitPrice) > 0)
    .map((line) => ({
      itemName: [line.serviceType, line.description].filter(Boolean).join(' - ') || 'Dịch vụ du lịch',
      quantity: String(Math.max(num(line.quantity), 1) * Math.max(num(line.serviceCount), 1)),
      unitPrice: String(num(line.unitPrice)),
      taxRate: String(num(line.vat)),
    }));
}

const itemTotal = (item: ItemDraft) => num(item.quantity) * num(item.unitPrice) * (1 + num(item.taxRate) / 100);

/** TourKit "yêu cầu hóa đơn": sales asks for a VAT invoice from the order; accounting approves it in Finance. */
export default function OrderInvoiceRequests({ order }: { order: InvoiceRequestOrder }) {
  const { can, permissionsReady } = usePermissions();
  const canView = can('finance.invoice.view');
  const canCreate = can('finance.invoice.create');
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    try {
      const response = await authFetch(`${API_URL}/api/finance/invoices?orderId=${encodeURIComponent(order.id)}&take=20`, { cache: 'no-store', headers: authHeaders() });
      if (!response.ok) return;
      const data = (await response.json()) as { rows?: InvoiceRow[] };
      setRows(Array.isArray(data.rows) ? data.rows : []);
    } catch {
      // list is informational; errors show on create
    }
  }

  useEffect(() => {
    if (permissionsReady && canView) void load();
  }, [order.id, permissionsReady, canView]);

  if (!permissionsReady || (!canView && !canCreate)) return null;

  function open() {
    setError('');
    setNotice('');
    setDraft({
      companyName: order.customer?.companyName || '',
      taxCode: order.customer?.taxCode || '',
      companyAddress: order.customer?.companyAddress || '',
      customerEmail: order.customerEmail || order.customer?.email || '',
      note: '',
      items: invoiceItemsFromSales(order.salesItems).length ? invoiceItemsFromSales(order.salesItems) : [{ itemName: `Dịch vụ du lịch ${order.name}`, quantity: '1', unitPrice: '', taxRate: '8' }],
    });
  }

  function setItem(index: number, key: keyof ItemDraft, value: string) {
    setDraft((current) => current && { ...current, items: current.items.map((item, at) => (at === index ? { ...item, [key]: value } : item)) });
  }

  async function submit() {
    if (!draft || busy) return;
    const items = draft.items.filter((item) => item.itemName.trim() && num(item.quantity) > 0);
    if (!items.length) {
      setError('Cần ít nhất một dòng hàng hóa / dịch vụ có số lượng.');
      return;
    }
    if (draft.taxCode.trim() && !draft.companyName.trim()) {
      setError('Nhập tên công ty khi có mã số thuế.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${API_URL}/api/finance/invoices`, {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          orderId: order.id,
          systemCode: order.systemCode,
          tourCode: order.tourCode || undefined,
          tourName: order.name,
          checkinDate: order.startDate || undefined,
          checkoutDate: order.endDate || undefined,
          customerId: order.customerId || undefined,
          customerName: order.customerName || undefined,
          customerPhone: order.customerPhone || undefined,
          customerEmail: draft.customerEmail.trim() || undefined,
          companyName: draft.companyName.trim() || undefined,
          taxCode: draft.taxCode.trim() || undefined,
          companyAddress: draft.companyAddress.trim() || undefined,
          invoiceType: 'VAT',
          note: `Yêu cầu xuất hóa đơn từ đơn ${order.systemCode}${draft.note.trim() ? `: ${draft.note.trim()}` : ''}`,
          items: items.map((item) => ({ itemName: item.itemName.trim(), quantity: num(item.quantity), unitPrice: num(item.unitPrice), taxRate: num(item.taxRate), unit: 'Gói' })),
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { message?: string | string[] } | null;
        throw new Error(Array.isArray(data?.message) ? data?.message.join('; ') : data?.message || `HTTP ${response.status}`);
      }
      setDraft(null);
      setNotice('Đã gửi yêu cầu xuất hóa đơn (hóa đơn nháp). Kế toán kiểm tra và duyệt trong Tài chính.');
      if (canView) await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không gửi được yêu cầu hóa đơn.');
    } finally {
      setBusy(false);
    }
  }

  const total = draft ? draft.items.reduce((sum, item) => sum + itemTotal(item), 0) : 0;
  const modal = draft ? (
    <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Yêu cầu xuất hóa đơn">
      <div className="modalPanel orderFinanceDraftModal orderInvoiceModal">
        <header><div><h2>Yêu cầu xuất hóa đơn</h2><span>Đơn {order.systemCode} · {order.name}</span></div><button type="button" className="secondaryButton" onClick={() => setDraft(null)}>Đóng</button></header>
        <div className="orderFinanceDraftGrid">
          <label>Tên công ty<input value={draft.companyName} onChange={(event) => setDraft({ ...draft, companyName: event.target.value })} /></label>
          <label>Mã số thuế<input value={draft.taxCode} onChange={(event) => setDraft({ ...draft, taxCode: event.target.value })} /></label>
          <label>Địa chỉ công ty<input value={draft.companyAddress} onChange={(event) => setDraft({ ...draft, companyAddress: event.target.value })} /></label>
          <label>Email nhận hóa đơn<input type="email" value={draft.customerEmail} onChange={(event) => setDraft({ ...draft, customerEmail: event.target.value })} /></label>
        </div>
        <table className="orderFinanceTable orderInvoiceItems">
          <thead><tr><th>Hàng hóa / dịch vụ</th><th>Số lượng</th><th>Đơn giá</th><th>VAT (%)</th><th>Thành tiền</th><th /></tr></thead>
          <tbody>
            {draft.items.map((item, index) => (
              <tr key={index}>
                <td><input aria-label="Tên hàng hóa" value={item.itemName} onChange={(event) => setItem(index, 'itemName', event.target.value)} /></td>
                <td><input aria-label="Số lượng" type="number" min="0" value={item.quantity} onChange={(event) => setItem(index, 'quantity', event.target.value)} /></td>
                <td><input aria-label="Đơn giá" type="number" min="0" value={item.unitPrice} onChange={(event) => setItem(index, 'unitPrice', event.target.value)} /></td>
                <td><input aria-label="VAT" type="number" min="0" value={item.taxRate} onChange={(event) => setItem(index, 'taxRate', event.target.value)} /></td>
                <td>{money(itemTotal(item))}</td>
                <td><button type="button" className="secondaryButton" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, at) => at !== index) })}>Xóa</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="orderInvoiceFooter">
          <button type="button" className="secondaryButton" onClick={() => setDraft({ ...draft, items: [...draft.items, { itemName: '', quantity: '1', unitPrice: '', taxRate: '8' }] })}>Thêm dòng</button>
          <strong>Tổng sau thuế: {money(total)}</strong>
        </div>
        <label className="orderInvoiceNote">Ghi chú cho kế toán<textarea rows={2} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} /></label>
        {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
        <div className="modalActions"><button type="button" className="secondaryButton" onClick={() => setDraft(null)}>Bỏ qua</button><button type="button" disabled={busy} onClick={submit}>{busy ? 'Đang gửi...' : 'Gửi yêu cầu'}</button></div>
      </div>
    </div>
  ) : null;

  return (
    <section className="orderFinancePanel orderInvoiceRequests">
      <div className="orderFinanceHistoryHeader">
        <div><h3>Hóa đơn VAT</h3><span>Yêu cầu xuất hóa đơn từ đơn; kế toán duyệt trong Tài chính.</span></div>
        <div className="orderFinanceHistoryActions">
          {canCreate ? <button type="button" onClick={open}>Yêu cầu xuất hóa đơn</button> : null}
          {canView ? <Link className="secondaryButton orderFinanceLink" href="/finance?tab=invoices">Mở hóa đơn trong Finance</Link> : null}
        </div>
      </div>
      {notice ? <p className="orderFinanceNotice" role="status">{notice}</p> : null}
      {canView ? (rows.length ? (
        <div className="orderFinanceTableWrap"><table className="orderFinanceTable"><thead><tr><th>Mã</th><th>Số hóa đơn</th><th>Công ty</th><th>Tổng sau thuế</th><th>Trạng thái</th></tr></thead><tbody>
          {rows.map((row) => <tr key={row.id}><td><strong>{row.invoiceCode}</strong></td><td>{row.invoiceNumber || '-'}</td><td>{row.companyName || '-'}</td><td>{money(row.totalAfterTax)}</td><td><span className={`statusPill status-${row.approvalStatus.toLowerCase()}`}>{row.approvalStatus === 'DRAFT' ? 'Chờ kế toán' : viStatus(row.approvalStatus)}</span></td></tr>)}
        </tbody></table></div>
      ) : <div className="orderFinanceHistoryState">Chưa có hóa đơn cho đơn hàng.</div>) : null}
      {modal && typeof document !== 'undefined' ? createPortal(modal, document.body) : null}
    </section>
  );
}
