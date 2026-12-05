'use client';
import { Loader2, Search, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';
import { useStaffNames } from '../StaffSelect';

export type Campaign = { id: string; code: string; name: string };
type Lead = {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  source: string | null;
  owner: string | null;
  createdAt: string;
};
type ConversionRow = { owner: string | null; campaignId: string | null; campaignName: string | null; customers: number; converted: number; rate: number };
type Conversion = { rows: ConversionRow[]; totals: { customers: number; converted: number; rate: number } };

const emptyConversion: Conversion = { rows: [], totals: { customers: 0, converted: 0, rate: 0 } };
const dateOnly = (value: string) => new Date(value).toLocaleDateString('vi-VN');

// Split ids into contiguous, near-equal chunks, one per owner, in the order given.
export function splitEvenly<T>(items: T[], owners: string[]): Array<{ owner: string; items: T[] }> {
  const size = Math.floor(items.length / owners.length);
  const extra = items.length % owners.length;
  let start = 0;
  return owners.map((owner, index) => {
    const count = size + (index < extra ? 1 : 0);
    const chunk = items.slice(start, start + count);
    start += count;
    return { owner, items: chunk };
  });
}

type Props = { campaigns: Campaign[]; canManage: boolean };

export default function LeadAssignmentClient({ campaigns, canManage }: Props) {
  const [filters, setFilters] = useState<Record<string, string>>({ unassigned: 'true' });
  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [conversion, setConversion] = useState<Conversion>(emptyConversion);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const staffNames = useStaffNames();
  const [owners, setOwners] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const setFilter = (key: string, value: string) => setFilters((current) => ({ ...current, [key]: value }));

  const load = async (next = filters) => {
    setLoading(true);
    setMessage('');
    try {
      const query = new URLSearchParams({ take: '200' });
      Object.entries(next).forEach(([key, value]) => {
        if (value) query.set(key, value);
      });
      const conversionQuery = new URLSearchParams();
      for (const key of ['campaignId', 'source', 'createdFrom', 'createdTo']) {
        if (next[key]) conversionQuery.set(key, next[key]);
      }
      const [leadResponse, conversionResponse] = await Promise.all([
        authFetch('/api/customers?' + query.toString(), { headers: authHeaders() }),
        authFetch('/api/customers/leads/conversion?' + conversionQuery.toString(), { headers: authHeaders() }),
      ]);
      if (!leadResponse.ok || !conversionResponse.ok) throw new Error('Không tải được dữ liệu chia số');
      const leadData = (await leadResponse.json()) as { rows: Lead[]; total: number };
      setLeads(leadData.rows);
      setTotal(leadData.total);
      setConversion(await conversionResponse.json());
      setSelected(new Set());
      setFilters(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được dữ liệu chia số');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // Load once on open; later loads come from the filter button.
  }, []);

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = leads.length > 0 && leads.every((lead) => selected.has(lead.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(leads.map((lead) => lead.id)));

  // Keep the staff-list order so the split is predictable.
  const ownerList = staffNames.filter((name) => owners.includes(name));
  const toggleOwner = (name: string) => setOwners((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]));

  const assign = async () => {
    const ids = leads.filter((lead) => selected.has(lead.id)).map((lead) => lead.id);
    if (!ids.length || !ownerList.length) return;
    setSaving(true);
    setMessage('');
    try {
      const plan = splitEvenly(ids, ownerList).filter((part) => part.items.length);
      for (const part of plan) {
        const response = await authFetch('/api/customers/bulk-update', {
          method: 'POST',
          headers: authJsonHeaders(),
          body: JSON.stringify({ customerIds: part.items, owner: part.owner, note: note || `Chia số cho ${part.owner}` }),
        });
        if (!response.ok) throw new Error(`Không gán được khách cho ${part.owner}`);
      }
      await load();
      setMessage('Đã chia: ' + plan.map((part) => `${part.owner} ${part.items.length} khách`).join(', ') + '.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không chia được khách hàng');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Khách trong danh sách</span><strong>{total}</strong></div>
        <div className="metric"><span>Đang chọn</span><strong>{selected.size}</strong></div>
        <div className="metric"><span>Khách đã có đơn</span><strong>{conversion.totals.converted} / {conversion.totals.customers}</strong></div>
        <div className="metric"><span>Tỷ lệ chốt</span><strong>{conversion.totals.rate}%</strong></div>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Tìm kiếm
            <input placeholder="Tên, SĐT, mã khách" value={filters.search || ''} onChange={(event) => setFilter('search', event.target.value)} />
          </label>
          <label>
            Người phụ trách
            <select value={filters.unassigned || ''} onChange={(event) => setFilter('unassigned', event.target.value)}>
              <option value="true">Chưa phân công</option>
              <option value="">Tất cả</option>
            </select>
          </label>
          <label>
            Nguồn khách
            <input value={filters.source || ''} onChange={(event) => setFilter('source', event.target.value)} />
          </label>
          <label>
            Chiến dịch
            <select value={filters.campaignId || ''} onChange={(event) => setFilter('campaignId', event.target.value)}>
              <option value="">Tất cả</option>
              {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
            </select>
          </label>
          <label>
            Tạo từ ngày
            <input type="date" value={filters.createdFrom || ''} onChange={(event) => setFilter('createdFrom', event.target.value)} />
          </label>
          <label>
            Đến ngày
            <input type="date" value={filters.createdTo || ''} onChange={(event) => setFilter('createdTo', event.target.value)} />
          </label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load({ unassigned: 'true' })}>Xóa lọc</button>
          <button type="button" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={17} /> : <Search size={17} />} Lọc
          </button>
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      {canManage ? (
        <section className="panel filterPanel">
          <fieldset style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
            <legend>Chia cho</legend>
            {staffNames.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px' }}>
                {staffNames.map((name) => (
                  <label key={name} style={{ display: 'inline-flex', flexDirection: 'row', alignItems: 'center', gap: 6, fontWeight: 400, whiteSpace: 'nowrap' }}>
                    <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={ownerList.includes(name)} onChange={() => toggleOwner(name)} />
                    {name}
                  </label>
                ))}
              </div>
            ) : (
              <p>Chưa tải được danh sách nhân viên.</p>
            )}
          </fieldset>
          <div className="filterGrid">
            <label>
              Ghi chú
              <input value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
          </div>
          <p>
            Chọn nhiều nhân viên để chia đều các khách đang chọn theo thứ tự trong bảng.
            {selected.size && ownerList.length
              ? ' Dự kiến: ' + splitEvenly([...selected], ownerList).map((part) => `${part.owner} ${part.items.length}`).join(', ') + '.'
              : ''}
          </p>
          <div className="hotelFormActions orderActions">
            <button type="button" disabled={saving || !selected.size || !ownerList.length} onClick={() => void assign()}>
              {saving ? <Loader2 size={17} /> : <UserPlus size={17} />} Chia {selected.size} khách
            </button>
          </div>
        </section>
      ) : null}

      <section className="panel listPanel">
        <div className="fitTableWrap">
          <table className="fitTable compactListTable">
            <thead>
              <tr>
                <th>{canManage ? <input type="checkbox" aria-label="Chọn tất cả" checked={allSelected} onChange={toggleAll} /> : null}</th>
                <th>Khách hàng</th>
                <th>SĐT</th>
                <th>Nguồn khách</th>
                <th>Người phụ trách</th>
                <th>Ngày tạo</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id}>
                  <td>
                    {canManage ? <input type="checkbox" aria-label={'Chọn ' + lead.fullName} checked={selected.has(lead.id)} onChange={() => toggle(lead.id)} /> : null}
                  </td>
                  <td><strong>{lead.fullName}</strong><br />{lead.code}</td>
                  <td>{lead.phone || ''}</td>
                  <td>{lead.source || ''}</td>
                  <td>{lead.owner || 'Chưa phân công'}</td>
                  <td>{dateOnly(lead.createdAt)}</td>
                </tr>
              ))}
              {!leads.length ? (
                <tr>
                  <td colSpan={6} className="orderListEmptyCell">{loading ? 'Đang tải…' : 'Không có khách hàng phù hợp.'}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel listPanel">
        <h2>Tỷ lệ chốt theo nhân viên và chiến dịch</h2>
        <p>Khách đã có đơn là khách có ít nhất một đơn hàng chưa xóa.</p>
        <div className="fitTableWrap">
          <table className="fitTable compactListTable">
            <thead>
              <tr>
                <th>Người phụ trách</th>
                <th>Chiến dịch</th>
                <th style={{ textAlign: 'right' }}>Số khách</th>
                <th style={{ textAlign: 'right' }}>Đã có đơn</th>
                <th style={{ textAlign: 'right' }}>Tỷ lệ chốt</th>
              </tr>
            </thead>
            <tbody>
              {conversion.rows.map((row) => (
                <tr key={`${row.owner ?? ''}|${row.campaignId ?? ''}`}>
                  <td>{row.owner || 'Chưa phân công'}</td>
                  <td>{row.campaignName || 'Không có chiến dịch'}</td>
                  <td style={{ textAlign: 'right' }}>{row.customers}</td>
                  <td style={{ textAlign: 'right' }}>{row.converted}</td>
                  <td style={{ textAlign: 'right' }}>{row.rate}%</td>
                </tr>
              ))}
              {!conversion.rows.length ? (
                <tr>
                  <td colSpan={5} className="orderListEmptyCell">Chưa có dữ liệu.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
