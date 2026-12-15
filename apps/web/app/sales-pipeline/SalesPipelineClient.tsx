'use client';
import { Loader2, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';
import { StaffSelect } from '../StaffSelect';
import CreateOpportunity from './CreateOpportunity';

type Opportunity = {
  id: string;
  title: string;
  stage: string;
  value: string | number;
  probability: string | number;
  expectedRevenue: string | number;
  expectedCloseAt: string | null;
  owner: string | null;
  note: string | null;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  createdAt: string;
  customer: {
    id: string;
    code: string;
    fullName: string;
    phone: string | null;
    source: string | null;
    owner: string | null;
    campaign: { id: string; code: string; name: string } | null;
  };
};
type StageSummary = { stage: string; count: number; value: number; expectedRevenue: number };

export type PipelineData = { rows: Opportunity[]; total: number; stages: StageSummary[] };
export type Campaign = { id: string; code: string; name: string };
export const emptyPipeline: PipelineData = { rows: [], total: 0, stages: [] };

const stageLabels: Record<string, string> = {
  NEW: 'Tạo mới',
  CONTACTED: 'Đã liên hệ',
  QUOTED: 'Đã báo giá',
  NEGOTIATING: 'Đang đàm phán',
  WON: 'Chốt đơn',
  LOST: 'Hủy',
};
const stageColors: Record<string, string> = {
  NEW: '#e0e7ff',
  CONTACTED: '#dbeafe',
  QUOTED: '#fef3c7',
  NEGOTIATING: '#ffedd5',
  WON: '#dcfce7',
  LOST: '#f3f4f6',
};
const stageKeys = Object.keys(stageLabels);

const money = (value: string | number) => Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const dateOnly = (value: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN') : '');
const stageLabel = (stage: string) => stageLabels[stage] || stage;

const SOS_STORAGE_KEY = 'smarttour.pipeline.sosHours';
export const SOS_DEFAULT_HOURS = 2;

/** A new opportunity nobody has moved out of "NEW" for longer than the limit (TourKit: Báo động SOS). */
export function isSosOpportunity(row: { stage: string; createdAt: string }, hours: number, now: number) {
  if (row.stage !== 'NEW') return false;
  const created = new Date(row.createdAt).getTime();
  return Number.isFinite(created) && now - created > hours * 60 * 60 * 1000;
}

type Props = { initialData: PipelineData; campaigns: Campaign[]; canManage: boolean };

export default function SalesPipelineClient({ initialData, campaigns, canManage }: Props) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [message, setMessage] = useState('');
  const [sosHours, setSosHours] = useState(SOS_DEFAULT_HOURS);
  const [sosOnly, setSosOnly] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(SOS_STORAGE_KEY));
    if (saved > 0) setSosHours(saved);
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const changeSosHours = (value: number) => {
    const hours = Math.min(720, Math.max(1, Math.round(value) || SOS_DEFAULT_HOURS));
    setSosHours(hours);
    window.localStorage.setItem(SOS_STORAGE_KEY, String(hours));
  };

  const setFilter = (key: string, value: string) => setFilters((current) => ({ ...current, [key]: value }));

  const load = async (next = filters) => {
    setLoading(true);
    setMessage('');
    try {
      const query = new URLSearchParams();
      Object.entries(next).forEach(([key, value]) => {
        if (value) query.set(key, value);
      });
      const response = await authFetch('/api/customers/opportunities?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không tải được danh sách cơ hội bán');
      setData(await response.json());
      setFilters(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được danh sách cơ hội bán');
    } finally {
      setLoading(false);
    }
  };

  const toggleStage = (stage: string) => void load({ ...filters, stage: filters.stage === stage ? '' : stage });

  const changeStage = async (row: Opportunity, stage: string) => {
    if (stage === row.stage) return;
    setSavingId(row.id);
    setMessage('');
    try {
      const response = await authFetch(`/api/customers/opportunities/${row.id}/stage`, {
        method: 'PATCH',
        headers: authJsonHeaders(),
        body: JSON.stringify({ stage }),
      });
      if (!response.ok) throw new Error('Không đổi được giai đoạn');
      await load();
      setMessage(`Đã chuyển "${row.title}" sang ${stageLabel(stage)}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không đổi được giai đoạn');
    } finally {
      setSavingId('');
    }
  };

  const summary = (stage: string) => data.stages.find((item) => item.stage === stage) || { stage, count: 0, value: 0, expectedRevenue: 0 };
  const otherStages = data.stages.filter((item) => !stageKeys.includes(item.stage));
  const sosIds = new Set(now ? data.rows.filter((row) => isSosOpportunity(row, sosHours, now)).map((row) => row.id) : []);
  const shownRows = sosOnly ? data.rows.filter((row) => sosIds.has(row.id)) : data.rows;

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        {[...stageKeys.map(summary), ...otherStages].map((item) => (
          <button
            key={item.stage}
            type="button"
            className="metric"
            onClick={() => toggleStage(item.stage)}
            style={{ background: stageColors[item.stage], outline: filters.stage === item.stage ? '2px solid #2563eb' : undefined }}
          >
            <span>{stageLabel(item.stage)}</span>
            <strong>{item.count}</strong>
            <small>{money(item.value)} đ</small>
          </button>
        ))}
      </section>

      {canManage ? <div className="sectionActions"><CreateOpportunity stages={stageKeys.map((key) => ({ key, label: stageLabels[key] }))} onCreated={(text) => { void load().then(() => setMessage(text)); }} /></div> : null}
      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Tìm kiếm
            <input placeholder="Tên cơ hội, khách hàng, SĐT" value={filters.search || ''} onChange={(event) => setFilter('search', event.target.value)} />
          </label>
          <label>
            Giai đoạn
            <select value={filters.stage || ''} onChange={(event) => setFilter('stage', event.target.value)}>
              <option value="">Tất cả</option>
              {stageKeys.map((stage) => <option key={stage} value={stage}>{stageLabels[stage]}</option>)}
            </select>
          </label>
          <label>
            Người phụ trách
            <StaffSelect value={filters.owner || ''} onChange={(owner) => setFilter('owner', owner)} emptyLabel="Tất cả" />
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
            Dự kiến chốt từ
            <input type="date" value={filters.closeFrom || ''} onChange={(event) => setFilter('closeFrom', event.target.value)} />
          </label>
          <label>
            Đến
            <input type="date" value={filters.closeTo || ''} onChange={(event) => setFilter('closeTo', event.target.value)} />
          </label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load({})}>Xóa lọc</button>
          <button type="button" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={17} /> : <Search size={17} />} Lọc
          </button>
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      <section className="panel listPanel">
        <p>
          {data.rows.length} / {data.total} cơ hội. Thêm cơ hội mới trong hồ sơ khách hàng ở mục CRM khách hàng.
        </p>
        <div className="pipelineSosBar" role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0', padding: '8px 12px', borderRadius: 8, background: sosIds.size ? '#fef2f2' : '#f8fafc', border: `1px solid ${sosIds.size ? '#fecaca' : '#e2e8f0'}` }}>
          <strong style={{ color: sosIds.size ? '#b91c1c' : undefined }}>Báo động SOS (&gt;{sosHours} giờ): {sosIds.size} cơ hội mới chưa xử lý</strong>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={sosOnly} onChange={(event) => setSosOnly(event.target.checked)} /> Chỉ xem SOS
          </label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }} title="Lưu trên trình duyệt này">
            Ngưỡng (giờ)
            <input type="number" min={1} max={720} value={sosHours} style={{ width: 72 }} onChange={(event) => changeSosHours(Number(event.target.value))} />
          </label>
        </div>
        <div className="fitTableWrap">
          <table className="fitTable compactListTable">
            <thead>
              <tr>
                <th>Cơ hội</th>
                <th>Khách hàng</th>
                <th>Nguồn / chiến dịch</th>
                <th>Người phụ trách</th>
                <th style={{ textAlign: 'right' }}>Giá trị</th>
                <th style={{ textAlign: 'right' }}>Xác suất</th>
                <th style={{ textAlign: 'right' }}>Doanh thu dự kiến</th>
                <th>Dự kiến chốt</th>
                <th>Giai đoạn</th>
              </tr>
            </thead>
            <tbody>
              {shownRows.map((row) => (
                <tr key={row.id} style={sosIds.has(row.id) ? { background: '#fef2f2' } : undefined}>
                  <td title={row.note || ''}><strong>{row.title}</strong>{row.attachmentUrl ? <><br /><a href={row.attachmentUrl} target="_blank" rel="noreferrer">📎 {row.attachmentName || 'File đính kèm'}</a></> : null}{sosIds.has(row.id) ? <><br /><span style={{ color: '#b91c1c', fontWeight: 600 }}>SOS · chờ {Math.floor((now - new Date(row.createdAt).getTime()) / 3_600_000)} giờ</span></> : null}</td>
                  <td>
                    <strong>{row.customer.fullName}</strong>
                    <br />
                    {row.customer.code}{row.customer.phone ? ` · ${row.customer.phone}` : ''}
                  </td>
                  <td>
                    {row.customer.source || ''}
                    {row.customer.campaign ? <><br />{row.customer.campaign.name}</> : null}
                  </td>
                  <td>{row.owner || row.customer.owner || ''}</td>
                  <td style={{ textAlign: 'right' }}>{money(row.value)}</td>
                  <td style={{ textAlign: 'right' }}>{Number(row.probability || 0)}%</td>
                  <td style={{ textAlign: 'right' }}>{money(row.expectedRevenue)}</td>
                  <td>{dateOnly(row.expectedCloseAt)}</td>
                  <td>
                    {canManage ? (
                      <select
                        value={row.stage}
                        disabled={savingId === row.id}
                        onChange={(event) => void changeStage(row, event.target.value)}
                        style={{ background: stageColors[row.stage] }}
                      >
                        {stageKeys.includes(row.stage) ? null : <option value={row.stage}>{row.stage}</option>}
                        {stageKeys.map((stage) => <option key={stage} value={stage}>{stageLabels[stage]}</option>)}
                      </select>
                    ) : (
                      <span style={{ background: stageColors[row.stage], padding: "2px 8px", borderRadius: 4 }}>{stageLabel(row.stage)}</span>
                    )}
                  </td>
                </tr>
              ))}
              {!data.rows.length ? (
                <tr>
                  <td colSpan={9} className="orderListEmptyCell">Không có cơ hội bán phù hợp.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
