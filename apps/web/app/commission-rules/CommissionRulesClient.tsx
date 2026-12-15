'use client';
import { Loader2, Plus, Save, X } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';
import { orderTypeLabels } from '../customer-debts/CustomerDebtsClient';

export type CommissionRule = {
  id: string;
  name: string;
  productType: string | null;
  basis: string;
  milestoneType: string;
  ratePercent: number;
  minRevenue: number | null;
  maxRevenue: number | null;
  isActive: boolean;
};
type Form = {
  name: string;
  productType: string;
  basis: string;
  milestoneType: string;
  ratePercent: string;
  minRevenue: string;
  maxRevenue: string;
  isActive: boolean;
};

const basisLabels: Record<string, string> = { REVENUE: 'Doanh thu', PROFIT: 'Lợi nhuận' };
const milestoneLabels: Record<string, string> = {
  CREATED: 'Ngày tạo đơn',
  CHECK_IN: 'Ngày đi (check-in)',
  CHECK_OUT: 'Ngày về (check-out)',
  PAYMENT_FULL: 'Ngày thanh toán đủ',
  APPROVED: 'Ngày duyệt quyết toán',
};
const emptyForm: Form = { name: '', productType: '', basis: 'REVENUE', milestoneType: 'CHECK_IN', ratePercent: '', minRevenue: '', maxRevenue: '', isActive: true };

const money = (value: number | null) => (value == null ? '' : Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 0 }));
const revenueRange = (rule: CommissionRule) => {
  if (rule.minRevenue == null && rule.maxRevenue == null) return 'Mọi mức doanh thu';
  if (rule.maxRevenue == null) return `Từ ${money(rule.minRevenue)} đ`;
  return `${money(rule.minRevenue ?? 0)} – ${money(rule.maxRevenue)} đ`;
};
const toForm = (rule: CommissionRule): Form => ({
  name: rule.name,
  productType: rule.productType || '',
  basis: rule.basis,
  milestoneType: rule.milestoneType,
  ratePercent: String(rule.ratePercent),
  minRevenue: rule.minRevenue == null ? '' : String(rule.minRevenue),
  maxRevenue: rule.maxRevenue == null ? '' : String(rule.maxRevenue),
  isActive: rule.isActive,
});

async function errorMessage(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join('; ');
    return body.message || fallback;
  } catch {
    return fallback;
  }
}

type Props = { initialRules: CommissionRule[]; canManage: boolean };

export default function CommissionRulesClient({ initialRules, canManage }: Props) {
  const [rules, setRules] = useState(initialRules);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const setField = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

  const reload = async () => {
    const response = await authFetch('/api/commission-rules', { headers: authHeaders() });
    if (response.ok) setRules(await response.json());
  };

  const openCreate = () => {
    setEditingId('new');
    setForm(emptyForm);
    setMessage('');
  };
  const openEdit = (rule: CommissionRule) => {
    setEditingId(rule.id);
    setForm(toForm(rule));
    setMessage('');
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const body = {
        name: form.name.trim(),
        productType: form.productType || null,
        basis: form.basis,
        milestoneType: form.milestoneType,
        ratePercent: Number(form.ratePercent),
        minRevenue: form.minRevenue === '' ? null : Number(form.minRevenue),
        maxRevenue: form.maxRevenue === '' ? null : Number(form.maxRevenue),
        isActive: form.isActive,
      };
      const isNew = editingId === 'new';
      const response = await authFetch(isNew ? '/api/commission-rules' : `/api/commission-rules/${editingId}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(await errorMessage(response, 'Không lưu được quy tắc hoa hồng'));
      await reload();
      setEditingId(null);
      setMessage(isNew ? 'Đã thêm quy tắc hoa hồng.' : 'Đã lưu quy tắc hoa hồng.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được quy tắc hoa hồng');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (rule: CommissionRule) => {
    setMessage('');
    const response = await authFetch(`/api/commission-rules/${rule.id}/active`, {
      method: 'PATCH',
      headers: authJsonHeaders(),
      body: JSON.stringify({ isActive: !rule.isActive }),
    });
    if (!response.ok) {
      setMessage(await errorMessage(response, 'Không đổi được trạng thái quy tắc'));
      return;
    }
    await reload();
    setMessage(rule.isActive ? `Đã tắt quy tắc "${rule.name}".` : `Đã bật quy tắc "${rule.name}".`);
  };

  return (
    <div className="orderPage">
      <section className="panel listPanel">
        <p>
          Khi đồng bộ báo cáo hoa hồng, mỗi đơn dùng quy tắc đang bật khớp loại đơn và mốc doanh thu; nếu không có thì dùng quy tắc mặc định
          của loại đơn đó (quy tắc không đặt khoảng doanh thu), sau đó tới quy tắc áp dụng cho mọi loại đơn. Đơn đã nhập sẵn tiền hoa hồng thì giữ số đã nhập.
          Các khoảng doanh thu của quy tắc đang bật cùng loại đơn không được chồng nhau; mỗi loại đơn chỉ có một quy tắc mặc định đang bật.
        </p>
        {canManage ? (
          <div className="hotelFormActions orderActions">
            <button type="button" onClick={openCreate}><Plus size={17} /> Thêm quy tắc</button>
          </div>
        ) : null}
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      {editingId ? (
        <section className="panel filterPanel">
          <h2>{editingId === 'new' ? 'Thêm quy tắc hoa hồng' : 'Sửa quy tắc hoa hồng'}</h2>
          <div className="filterGrid">
            <label>
              Tên quy tắc
              <input value={form.name} maxLength={120} onChange={(event) => setField('name', event.target.value)} />
            </label>
            <label>
              Loại đơn
              <select value={form.productType} onChange={(event) => setField('productType', event.target.value)}>
                <option value="">Mọi loại đơn</option>
                {Object.entries(orderTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              Tính trên
              <select value={form.basis} onChange={(event) => setField('basis', event.target.value)}>
                {Object.entries(basisLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              Mốc ghi nhận
              <select value={form.milestoneType} onChange={(event) => setField('milestoneType', event.target.value)}>
                {Object.entries(milestoneLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              Tỷ lệ (%)
              <input type="number" min={0} max={100} step="0.01" value={form.ratePercent} onChange={(event) => setField('ratePercent', event.target.value)} />
            </label>
            <label>
              Doanh thu từ (đ)
              <input type="number" min={0} placeholder="Để trống = 0" value={form.minRevenue} onChange={(event) => setField('minRevenue', event.target.value)} />
            </label>
            <label>
              Doanh thu đến (đ)
              <input type="number" min={0} placeholder="Để trống = không giới hạn" value={form.maxRevenue} onChange={(event) => setField('maxRevenue', event.target.value)} />
            </label>
            <label>
              <span>
                <input type="checkbox" checked={form.isActive} onChange={(event) => setField('isActive', event.target.checked)} /> Đang áp dụng
              </span>
            </label>
          </div>
          <div className="hotelFormActions orderActions">
            <button type="button" className="secondaryButton" disabled={saving} onClick={() => setEditingId(null)}><X size={17} /> Hủy</button>
            <button type="button" disabled={saving || !form.name.trim() || form.ratePercent === ''} onClick={() => void save()}>
              {saving ? <Loader2 size={17} /> : <Save size={17} />} Lưu
            </button>
          </div>
        </section>
      ) : null}

      <section className="panel listPanel">
        <div className="fitTableWrap">
          <table className="fitTable compactListTable">
            <thead>
              <tr>
                <th>Tên quy tắc</th>
                <th>Loại đơn</th>
                <th>Mốc doanh thu</th>
                <th>Tính trên</th>
                <th style={{ textAlign: 'right' }}>Tỷ lệ</th>
                <th>Mốc ghi nhận</th>
                <th>Trạng thái</th>
                {canManage ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} style={{ opacity: rule.isActive ? 1 : 0.55 }}>
                  <td><strong>{rule.name}</strong></td>
                  <td>{rule.productType ? orderTypeLabels[rule.productType] || rule.productType : 'Mọi loại đơn'}</td>
                  <td>{revenueRange(rule)}</td>
                  <td>{basisLabels[rule.basis] || rule.basis}</td>
                  <td style={{ textAlign: 'right' }}>{Number(rule.ratePercent).toLocaleString('vi-VN')}%</td>
                  <td>{milestoneLabels[rule.milestoneType] || rule.milestoneType}</td>
                  <td>{rule.isActive ? 'Đang áp dụng' : 'Đã tắt'}</td>
                  {canManage ? (
                    <td>
                      <button type="button" className="secondaryButton" onClick={() => openEdit(rule)}>Sửa</button>{' '}
                      <button type="button" className="secondaryButton" onClick={() => void toggleActive(rule)}>{rule.isActive ? 'Tắt' : 'Bật'}</button>
                    </td>
                  ) : null}
                </tr>
              ))}
              {!rules.length ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="orderListEmptyCell">Chưa có quy tắc hoa hồng.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
