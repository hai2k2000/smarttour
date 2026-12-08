'use client';

import { Download, FileSpreadsheet, Mail, Printer } from 'lucide-react';
import { useRef, useState } from 'react';
import { authFetch, authHeaders } from '../../authFetch';
import { usePermissions } from '../../usePermissions';
import type { OrderRouteType } from '../order-config';
import { downloadXlsx } from '../../xlsx-writer';
import OrderEmailDialog from './OrderEmailDialog';
import { orderTourDocumentSheets, orderTourSheetFileName } from './order-tour-sheets';
import {
  downloadOrderTourDocument,
  orderSuppliers,
  orderTourDocumentKinds,
  type OrderTourDocumentKind,
  type OrderTourDocumentsModel,
  printOrderTourDocument,
} from './order-tour-documents';

type Props = {
  type: OrderRouteType;
  orderId: string | null;
  disabled: boolean;
  onMessage(message: string): void;
};

function browserApiBase() {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
  if (typeof window === 'undefined') return apiBase;
  if (apiBase.includes('smarttour-api-1')) return `http://${window.location.hostname}:4000`;
  return apiBase;
}

async function responseMessage(response: Response) {
  const data: unknown = await response.json().catch(() => null);
  const message = data && typeof data === 'object' && 'message' in data ? (data as { message?: unknown }).message : null;
  if (typeof message === 'string' && message.trim()) return message;
  if (Array.isArray(message)) return message.filter((item) => typeof item === 'string').join(', ');
  return response.statusText || `HTTP ${response.status}`;
}

/** Tour paperwork (lệnh điều tour, quyết toán, danh sách thành viên, bàn giao) for a saved order. */
export default function OrderTourDocumentActions({ type, orderId, disabled, onMessage }: Props) {
  const { can, permissionsReady } = usePermissions();
  const [kind, setKind] = useState<OrderTourDocumentKind>('tour-order');
  const [busy, setBusy] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string }> | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const inFlight = useRef(false);

  if (!permissionsReady || !orderId || !can('order.view') || !can('order.export')) return null;

  async function fetchModel() {
    const response = await authFetch(`${browserApiBase()}/api/orders/${type}/${orderId}/tour-documents`, { cache: 'no-store', headers: authHeaders() });
    if (!response.ok) throw new Error(`Không tải được chứng từ: ${await responseMessage(response)}`);
    return response.json() as Promise<OrderTourDocumentsModel>;
  }

  // The supplier booking request is per supplier: load the suppliers on this order when it is picked.
  async function chooseKind(next: OrderTourDocumentKind) {
    setKind(next);
    if (next !== 'supplier-booking' || suppliers) return;
    try {
      const list = orderSuppliers(await fetchModel()).map((entry) => ({ id: entry.id, name: entry.name }));
      setSuppliers(list);
      setSupplierId(list[0]?.id ?? '');
      if (!list.length) onMessage('Đơn chưa có dịch vụ gắn nhà cung cấp ở phần Điều hành dịch vụ.');
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Không tải được danh sách nhà cung cấp của đơn.');
    }
  }
  const options = kind === 'supplier-booking' && supplierId ? { supplierId } : {};

  const kinds = orderTourDocumentKinds(type);
  const label = kinds.find((entry) => entry.kind === kind)?.label ?? 'Chứng từ';

  async function run(mode: 'word' | 'print' | 'excel') {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    let popup: Window | null = null;
    try {
      if (mode === 'print') {
        popup = window.open('', '_blank');
        if (!popup) {
          onMessage('Không mở được cửa sổ In / PDF. Cho phép cửa sổ bật lên cho trang này rồi thử lại.');
          return;
        }
        popup.opener = null;
        popup.document.write('<!doctype html><html lang="vi"><body><p>Đang tải dữ liệu đã lưu...</p></body></html>');
      }
      const model = await fetchModel();
      if (popup) {
        printOrderTourDocument(popup, model, kind, options);
        onMessage(`Đã mở bản In / PDF: ${label}.`);
      } else if (mode === 'excel') {
        const sheets = orderTourDocumentSheets(model, kind, options);
        if (!sheets.length) {
          onMessage(`${label} chưa có bản Excel.`);
          return;
        }
        downloadXlsx(orderTourSheetFileName(model, kind, options), sheets);
        onMessage(`Đã tải ${label} (.xlsx).`);
      } else {
        downloadOrderTourDocument(model, kind, options);
        onMessage(`Đã tải ${label} (.doc).`);
      }
    } catch (error) {
      try {
        popup?.close();
      } catch {
        // popup may already be closed
      }
      onMessage(error instanceof Error && error.message ? error.message : 'Không xuất được chứng từ.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const off = disabled || busy;
  return (
    <span className="orderTourDocuments">
      <select aria-label="Chọn chứng từ tour" value={kind} disabled={off} onChange={(event) => void chooseKind(event.target.value as OrderTourDocumentKind)}>
        {kinds.map((entry) => <option key={entry.kind} value={entry.kind}>{entry.label}</option>)}
      </select>
      {kind === 'supplier-booking' && suppliers?.length ? (
        <select aria-label="Chọn nhà cung cấp" value={supplierId} disabled={off} onChange={(event) => setSupplierId(event.target.value)}>
          {suppliers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      ) : null}
      <button type="button" className="secondaryButton" disabled={off} onClick={() => run('word')} title={`Tải ${label} dạng Word`}>
        <Download size={17} /> Word
      </button>
      <button type="button" className="secondaryButton" disabled={off} onClick={() => run('excel')} title={`Tải ${label} dạng Excel`}>
        <FileSpreadsheet size={17} /> Excel
      </button>
      <button type="button" className="secondaryButton" disabled={off} onClick={() => run('print')} title={`In ${label}`}>
        <Printer size={17} /> In
      </button>
      <button type="button" className="secondaryButton" disabled={off} onClick={() => setEmailing(true)} title={`Gửi ${label} qua email`}>
        <Mail size={17} /> Email
      </button>
      {emailing ? <OrderEmailDialog apiBase={browserApiBase()} typePath={type} orderId={orderId} kind={kind} label={label} supplierId={options.supplierId} onClose={() => setEmailing(false)} onSent={onMessage} /> : null}
    </span>
  );
}
