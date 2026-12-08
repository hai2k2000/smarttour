'use client';

import { UserPlus, X } from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';

/**
 * Pickers that tie an order to master data the way TourKit does:
 * customer from CRM (search by name/phone, quick create), supplier → service for cost lines,
 * and guides from the guide list.
 */

export type ServiceSupplierOption = {
  id: string;
  supplierCode: string | null;
  name: string;
  category: { id: string; name: string } | null;
  supplierServices: Array<{ id: string; sku: string | null; serviceName: string; netPrice: unknown; sellingPrice: unknown }>;
};

export type GuideOption = { id: string; guideCode: string; fullName: string; phone: string | null; languages: string[] };

export type CustomerOption = {
  id: string;
  code: string;
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  kind: string | null;
  type: { name: string } | null;
};

type PickerData = { suppliers: ServiceSupplierOption[]; guides: GuideOption[] };

export const OrderPickerContext = createContext<PickerData>({ suppliers: [], guides: [] });

function browserApiBase() {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
  if (typeof window === 'undefined') return apiBase;
  if (apiBase.includes('smarttour-api-1')) return `http://${window.location.hostname}:4000`;
  return apiBase;
}

async function getJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await authFetch(`${browserApiBase()}${path}`, { cache: 'no-store', headers: authHeaders() });
    return response.ok ? ((await response.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Loads supplier/service and guide options once the order form is open. */
export function useOrderPickerData(enabled: boolean): PickerData {
  const [data, setData] = useState<PickerData>({ suppliers: [], guides: [] });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void Promise.all([
      getJson<ServiceSupplierOption[]>('/api/orders/service-options', []),
      getJson<GuideOption[]>('/api/orders/guide-options', []),
    ]).then(([suppliers, guides]) => alive && setData({ suppliers, guides }));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return data;
}

const price = (value: unknown) => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
};

type RowValues = { supplierId?: string; serviceId?: string; guideId?: string } | undefined;
type SetField = (key: string, value: unknown) => void;

function groupedSuppliers(suppliers: ServiceSupplierOption[]) {
  const groups = new Map<string, ServiceSupplierOption[]>();
  for (const supplier of suppliers) {
    const key = supplier.category?.name || 'Khác';
    groups.set(key, [...(groups.get(key) ?? []), supplier]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'vi'));
}

/** Supplier select for any cost/estimate/revenue line. Changing supplier drops a service that belongs to another one. */
export function SupplierPickerCell({ row, setField }: { row: RowValues; setField: SetField }) {
  const { suppliers } = useContext(OrderPickerContext);
  const selected = row?.supplierId ?? '';
  const known = suppliers.some((supplier) => supplier.id === selected);
  return (
    <select
      value={selected}
      onChange={(event) => {
        const supplierId = event.target.value;
        setField('supplierId', supplierId);
        const supplier = suppliers.find((option) => option.id === supplierId);
        if (!supplier?.supplierServices.some((service) => service.id === row?.serviceId)) setField('serviceId', '');
        if (supplier?.category?.name) setField('serviceType', supplier.category.name);
      }}
    >
      <option value="">Chọn nhà cung cấp</option>
      {selected && !known ? <option value={selected}>NCC đã lưu (ngừng hoạt động)</option> : null}
      {groupedSuppliers(suppliers).map(([group, list]) => (
        <optgroup key={group} label={group}>
          {list.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.supplierCode ? ` (${supplier.supplierCode})` : ''}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** Service select limited to the chosen supplier; fills the price (NET for cost lines, selling for revenue lines). */
export function ServicePickerCell({ row, setField, priceField, fillDescription = true }: { row: RowValues; setField: SetField; priceField: 'netPrice' | 'unitPrice'; fillDescription?: boolean }) {
  const { suppliers } = useContext(OrderPickerContext);
  const supplier = suppliers.find((option) => option.id === row?.supplierId);
  const services = supplier?.supplierServices ?? [];
  const selected = row?.serviceId ?? '';
  const known = services.some((service) => service.id === selected);
  return (
    <select
      value={selected}
      disabled={!row?.supplierId}
      onChange={(event) => {
        const serviceId = event.target.value;
        setField('serviceId', serviceId);
        const service = services.find((option) => option.id === serviceId);
        if (!service) return;
        if (fillDescription) setField('description', service.serviceName);
        setField(priceField, price(priceField === 'netPrice' ? service.netPrice : service.sellingPrice));
      }}
    >
      <option value="">{row?.supplierId ? 'Chọn dịch vụ' : 'Chọn NCC trước'}</option>
      {selected && !known ? <option value={selected}>Dịch vụ đã lưu</option> : null}
      {services.map((service) => <option key={service.id} value={service.id}>{service.serviceName}{service.sku ? ` (${service.sku})` : ''}</option>)}
    </select>
  );
}

/** Guide select; fills name, phone and languages so the printed papers stay readable. */
export function GuidePickerCell({ row, setField }: { row: RowValues; setField: SetField }) {
  const { guides } = useContext(OrderPickerContext);
  const selected = row?.guideId ?? '';
  const known = guides.some((guide) => guide.id === selected);
  return (
    <select
      value={selected}
      onChange={(event) => {
        const guideId = event.target.value;
        setField('guideId', guideId);
        const guide = guides.find((option) => option.id === guideId);
        if (!guide) return;
        setField('guideName', guide.fullName);
        setField('phone', guide.phone ?? '');
        setField('language', guide.languages.join(', '));
      }}
    >
      <option value="">Nhập tay / chọn HDV</option>
      {selected && !known ? <option value={selected}>HDV đã lưu</option> : null}
      {guides.map((guide) => <option key={guide.id} value={guide.id}>{guide.fullName} ({guide.guideCode})</option>)}
    </select>
  );
}

type CustomerFields = { customerName: string; customerPhone: string; customerEmail: string; customerAddress: string };

/**
 * Customer from CRM: type a name or phone to search; picking one links the order (customerId) and fills the contact fields.
 * With customer.manage the typed name/phone can be saved as a new CRM customer and linked right away.
 */
export function CustomerPicker({
  customerId,
  fields,
  canCreate,
  onPick,
  onMessage,
}: {
  customerId: string;
  fields: CustomerFields;
  canCreate: boolean;
  onPick(customer: CustomerOption | null): void;
  onMessage(message: string): void;
}) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<CustomerOption[]>([]);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const keyword = search.trim();
    if (keyword.length < 2) {
      setResults([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void getJson<CustomerOption[]>(`/api/orders/customer-options?search=${encodeURIComponent(keyword)}`, []).then((rows) => {
        if (!alive) return;
        setResults(rows);
        setOpen(true);
      });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [search]);

  async function createFromForm() {
    if (!fields.customerName.trim() || !fields.customerPhone.trim()) {
      onMessage('Nhập họ tên và số điện thoại khách trước khi lưu vào CRM.');
      return;
    }
    setCreating(true);
    try {
      const response = await authFetch(`${browserApiBase()}/api/customers`, {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          fullName: fields.customerName.trim(),
          phone: fields.customerPhone.trim(),
          ...(fields.customerEmail.trim() ? { email: fields.customerEmail.trim() } : {}),
          ...(fields.customerAddress.trim() ? { address: fields.customerAddress.trim() } : {}),
        }),
      });
      const data = (await response.json().catch(() => null)) as (CustomerOption & { message?: unknown }) | null;
      if (!response.ok || !data?.id) {
        const detail = data && typeof data.message === 'string' ? data.message : `HTTP ${response.status}`;
        onMessage(`Không tạo được khách hàng: ${detail}`);
        return;
      }
      onPick(data);
      onMessage(`Đã lưu khách ${data.fullName} vào CRM và gắn vào đơn.`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="span2 orderCustomerPicker">
      <label>
        Tìm khách trong CRM (tên, SĐT, mã)
        <input
          value={search}
          placeholder={customerId ? 'Đơn đã gắn khách CRM. Gõ để đổi khách khác' : 'Gõ ít nhất 2 ký tự'}
          onChange={(event) => setSearch(event.target.value)}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
      </label>
      {open && results.length ? (
        <ul className="orderCustomerResults" role="listbox">
          {results.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onPick(customer);
                  setSearch('');
                  setOpen(false);
                }}
              >
                <strong>{customer.fullName}</strong> · {customer.phone} <span className="muted">{customer.code}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {open && search.trim().length >= 2 && !results.length ? <p className="muted">Không tìm thấy khách phù hợp.</p> : null}
      <div className="orderCustomerLink">
        {customerId ? (
          <span className="statusChip">Đã gắn khách CRM
            <button type="button" className="iconButton" aria-label="Bỏ gắn khách CRM" onClick={() => onPick(null)}><X size={13} /></button>
          </span>
        ) : (
          <span className="muted">Chưa gắn khách CRM</span>
        )}
        {!customerId && canCreate ? (
          <button type="button" className="secondaryButton" disabled={creating} onClick={createFromForm}>
            <UserPlus size={15} /> {creating ? 'Đang lưu...' : 'Lưu khách đang nhập vào CRM'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
