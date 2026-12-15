'use client';
import { Copy, Loader2, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';

type Scope = 'EMPLOYEE' | 'BRANCH';
type ProgressRow = {
  id: string | null;
  targetName: string;
  revenueTarget: number;
  orderTarget: number;
  note: string | null;
  revenue: number;
  orderCount: number;
  profit: number;
  revenueRate: number | null;
  orderRate: number | null;
  revenueWeight: number;
  score: number | null;
};
type Progress = {
  period: string;
  scope: Scope;
  from: string;
  to: string;
  rows: ProgressRow[];
  totals: { revenueTarget: number; orderTarget: number; revenue: number; orderCount: number; revenueRate: number | null; orderRate: number | null };
};
type Form = { targetName: string; revenueTarget: string; orderTarget: string; revenueWeight: string; note: string };

const scopeLabels: Record<Scope, string> = { EMPLOYEE: 'Nhân viên', BRANCH: 'Chi nhánh' };
const emptyForm: Form = { targetName: '', revenueTarget: '', orderTarget: '', revenueWeight: '70', note: '' };
const unassignedNames = new Set(['Chưa gắn nhân viên', 'Chưa gắn chi nhánh']);

const money = (value: number) => Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const currentPeriod = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};
const shiftPeriod = (period: string, months: number) => {
  const [year, month] = period.split('-').map(Number);
  const value = new Date(year, month - 1 + months, 1);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`;
};
const periodLabel = (period: string) => {
  const [year, month] = period.split('-');
  return `tháng ${Number(month)}/${year}`;
};

function RateCell({ rate }: { rate: number | null }) {
  if (rate == null) return <span style={{ color: '#6b7280' }}>Chưa đặt</span>;
  const color = rate >= 100 ? '#166534' : rate >= 70 ? '#92400e' : '#b91c1c';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ display: 'inline-block', width: 60, height: 6, background: '#e5e7eb', borderRadius: 3 }}>
        <span style={{ display: 'block', width: `${Math.min(rate, 100)}%`, height: 6, background: color, borderRadius: 3 }} />
      </span>
      <strong style={{ color }}>{rate}%</strong>
    </span>
  );
}

async function errorMessage(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join('; ');
    return body.message || fallback;
  } catch {
    return fallback;
  }
}

export default function KpiClient({ canManage }: { canManage: boolean }) {
  const [period, setPeriod] = useState(currentPeriod);
  const [scope, setScope] = useState<Scope>('EMPLOYEE');
  const [data, setData] = useState<Progress | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = async (nextPeriod = period, nextScope = scope) => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ period: nextPeriod, scope: nextScope });
      const response = await authFetch('/api/kpi/progress?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error(await errorMessage(response, 'Không tải được KPI'));
      setData(await response.json());
      setPeriod(nextPeriod);
      setScope(nextScope);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được KPI');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // Load once on open; later loads come from the controls.
  }, []);

  const openForm = (row?: ProgressRow) => {
    setMessage('');
    setForm(
      row
        ? { targetName: row.targetName, revenueTarget: row.revenueTarget ? String(row.revenueTarget) : '', orderTarget: row.orderTarget ? String(row.orderTarget) : '', revenueWeight: String(row.revenueWeight ?? 70), note: row.note || '' }
        : emptyForm,
    );
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setMessage('');
    try {
      const response = await authFetch('/api/kpi/targets', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          period,
          scope,
          targetName: form.targetName.trim(),
          revenueTarget: Number(form.revenueTarget || 0),
          orderTarget: Number(form.orderTarget || 0),
          revenueWeight: Math.min(100, Math.max(0, Math.round(Number(form.revenueWeight || 70)))),
          note: form.note.trim(),
        }),
      });
      if (!response.ok) throw new Error(await errorMessage(response, 'Không lưu được chỉ tiêu'));
      setForm(null);
      await load();
      setMessage(`Đã lưu chỉ tiêu cho ${form.targetName.trim()}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được chỉ tiêu');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: ProgressRow) => {
    if (!row.id || !window.confirm(`Xóa chỉ tiêu ${periodLabel(period)} của ${row.targetName}?`)) return;
    setMessage('');
    const response = await authFetch(`/api/kpi/targets/${row.id}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      setMessage(await errorMessage(response, 'Không xóa được chỉ tiêu'));
      return;
    }
    await load();
    setMessage(`Đã xóa chỉ tiêu của ${row.targetName}.`);
  };

  const copyPrevious = async () => {
    const fromPeriod = shiftPeriod(period, -1);
    setMessage('');
    const response = await authFetch('/api/kpi/targets/copy', {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify({ fromPeriod, toPeriod: period, scope }),
    });
    if (!response.ok) {
      setMessage(await errorMessage(response, 'Không sao chép được chỉ tiêu'));
      return;
    }
    const result = (await response.json()) as { copied: number };
    await load();
    setMessage(`Đã sao chép ${result.copied} chỉ tiêu từ ${periodLabel(fromPeriod)}.`);
  };

  const totals = data?.totals;
  const nameLabel = scopeLabels[scope];

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Chỉ tiêu doanh thu</span><strong>{money(totals?.revenueTarget ?? 0)}</strong></div>
        <div className="metric"><span>Doanh thu thực tế</span><strong>{money(totals?.revenue ?? 0)}</strong><small><RateCell rate={totals?.revenueRate ?? null} /></small></div>
        <div className="metric"><span>Chỉ tiêu số đơn</span><strong>{totals?.orderTarget ?? 0}</strong></div>
        <div className="metric"><span>Số đơn thực tế</span><strong>{totals?.orderCount ?? 0}</strong><small><RateCell rate={totals?.orderRate ?? null} /></small></div>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Tháng
            <input type="month" value={period} onChange={(event) => event.target.value && void load(event.target.value, scope)} />
          </label>
          <label>
            Đặt chỉ tiêu cho
            <select value={scope} onChange={(event) => void load(period, event.target.value as Scope)}>
              {Object.entries(scopeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(shiftPeriod(period, -1), scope)}>Tháng trước</button>
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(currentPeriod(), scope)}>Tháng này</button>
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(shiftPeriod(period, 1), scope)}>Tháng sau</button>
          <button type="button" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={17} /> : <Search size={17} />} Tải lại
          </button>
          {canManage ? (
            <>
              <button type="button" className="secondaryButton" onClick={() => void copyPrevious()}><Copy size={17} /> Chép chỉ tiêu tháng trước</button>
              <button type="button" onClick={() => openForm()}><Plus size={17} /> Thêm chỉ tiêu</button>
            </>
          ) : null}
        </div>
        <p>
          Thực tế tính từ các đơn tạo trong {periodLabel(period)}, cùng cách tính với báo cáo Hiệu suất nhân viên
          (nhân viên là người điều hành hoặc người tạo đơn). Tên phải khớp đúng tên trong báo cáo.
          Tỷ lệ đạt tổng chỉ tính trên những dòng đã đặt chỉ tiêu; doanh thu và số đơn thực tế ở trên vẫn là tổng của mọi dòng.
        </p>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      {form ? (
        <section className="panel filterPanel">
          <h2>Chỉ tiêu {periodLabel(period)}</h2>
          <div className="filterGrid">
            <label>
              {nameLabel}
              <input list="kpi-names" maxLength={180} value={form.targetName} onChange={(event) => setForm({ ...form, targetName: event.target.value })} />
              <datalist id="kpi-names">
                {(data?.rows || []).filter((row) => !unassignedNames.has(row.targetName)).map((row) => <option key={row.targetName} value={row.targetName} />)}
              </datalist>
            </label>
            <label>
              Doanh thu (đ)
              <input type="number" min={0} value={form.revenueTarget} onChange={(event) => setForm({ ...form, revenueTarget: event.target.value })} />
            </label>
            <label>
              Số đơn
              <input type="number" min={0} step={1} value={form.orderTarget} onChange={(event) => setForm({ ...form, orderTarget: event.target.value })} />
            </label>
            <label title="Phần còn lại là trọng số của số đơn">
              Trọng số doanh thu (%)
              <input type="number" min={0} max={100} step={5} value={form.revenueWeight} onChange={(event) => setForm({ ...form, revenueWeight: event.target.value })} />
            </label>
            <label>
              Ghi chú
              <input maxLength={500} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
            </label>
          </div>
          <div className="hotelFormActions orderActions">
            <button type="button" className="secondaryButton" disabled={saving} onClick={() => setForm(null)}><X size={17} /> Hủy</button>
            <button type="button" disabled={saving || !form.targetName.trim()} onClick={() => void save()}>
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
                <th>{nameLabel}</th>
                <th style={{ textAlign: 'right' }}>Chỉ tiêu doanh thu</th>
                <th style={{ textAlign: 'right' }}>Doanh thu thực tế</th>
                <th>Đạt doanh thu</th>
                <th style={{ textAlign: 'right' }}>Chỉ tiêu số đơn</th>
                <th style={{ textAlign: 'right' }}>Số đơn thực tế</th>
                <th>Đạt số đơn</th>
                <th title="Điểm KPI = đạt doanh thu × trọng số doanh thu + đạt số đơn × phần còn lại">Điểm KPI</th>
                <th style={{ textAlign: 'right' }}>Lợi nhuận</th>
                {canManage ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {(data?.rows || []).map((row) => (
                <tr key={row.targetName}>
                  <td title={row.note || ''}><strong>{row.targetName}</strong></td>
                  <td style={{ textAlign: 'right' }}>{row.revenueTarget ? money(row.revenueTarget) : ''}</td>
                  <td style={{ textAlign: 'right' }}>{money(row.revenue)}</td>
                  <td><RateCell rate={row.revenueRate} /></td>
                  <td style={{ textAlign: 'right' }}>{row.orderTarget || ''}</td>
                  <td style={{ textAlign: 'right' }}>{row.orderCount}</td>
                  <td><RateCell rate={row.orderRate} /></td>
                  <td title={row.revenueTarget && row.orderTarget ? `Doanh thu ${row.revenueWeight}% · Số đơn ${100 - row.revenueWeight}%` : ''}><RateCell rate={row.score} /></td>
                  <td style={{ textAlign: 'right' }}>{money(row.profit)}</td>
                  {canManage ? (
                    <td>
                      {unassignedNames.has(row.targetName) ? null : (
                        <button type="button" className="secondaryButton" onClick={() => openForm(row)}>{row.id ? 'Sửa' : 'Đặt chỉ tiêu'}</button>
                      )}
                      {row.id ? (
                        <>
                          {' '}
                          <button type="button" className="secondaryButton" aria-label={'Xóa chỉ tiêu của ' + row.targetName} onClick={() => void remove(row)}>
                            <Trash2 size={15} />
                          </button>
                        </>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
              {!data?.rows.length ? (
                <tr>
                  <td colSpan={canManage ? 10 : 9} className="orderListEmptyCell">{loading ? 'Đang tải…' : `Chưa có chỉ tiêu hay đơn hàng nào trong ${periodLabel(period)}.`}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
