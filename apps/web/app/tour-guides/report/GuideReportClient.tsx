'use client';
import { Download, Loader2, Search, Star } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { authFetch, authHeaders } from '../../authFetch';

type Row = {
  guideId: string;
  guideCode: string;
  fullName: string;
  phone: string | null;
  languages: string[];
  tours: number;
  otherSchedules: number;
  daysGuided: number;
  utilization: number;
  guests: number;
  feedbackCount: number;
  averageScore: number | null;
};
type Report = {
  periodDays: number;
  rows: Row[];
  totals: { guides: number; activeGuides: number; tours: number; daysGuided: number; guests: number; averageScore: number | null };
};

const pad = (value: number) => String(value).padStart(2, '0');
const isoDay = (value: Date) => `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
/** Local calendar day → start of that day in the browser's time zone, as ISO. */
const dayStart = (value: string) => new Date(`${value}T00:00:00`).toISOString();
const nextDay = (value: string) => {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString();
};

function csvCell(value: string | number | null) {
  const text = value == null ? '' : String(value);
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function GuideReportClient() {
  const today = new Date();
  const [from, setFrom] = useState(isoDay(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(isoDay(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
  const [onlyActive, setOnlyActive] = useState(true);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setMessage('');
    try {
      const query = new URLSearchParams({ from: dayStart(from), to: nextDay(to) });
      const response = await authFetch('/api/tour-guides/report?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || 'Không tải được báo cáo');
      }
      setReport(await response.json());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được báo cáo');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
    // Load once on open; later loads use the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = (report?.rows || []).filter((row) => !onlyActive || row.daysGuided > 0 || row.otherSchedules > 0);

  function exportCsv() {
    const header = ['Mã HDV', 'Họ tên', 'SĐT', 'Ngôn ngữ', 'Số tour', 'Lịch khác', 'Ngày dẫn', 'Tỷ lệ (%)', 'Lượt khách', 'Số đánh giá', 'Điểm TB'];
    const lines = rows.map((row) => [row.guideCode, row.fullName, row.phone, row.languages.join(' / '), row.tours, row.otherSchedules, row.daysGuided, row.utilization, row.guests, row.feedbackCount, row.averageScore].map(csvCell).join(','));
    const blob = new Blob(['﻿' + [header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `bao-cao-hdv-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>HDV có lịch / tổng</span><strong>{report ? `${report.totals.activeGuides} / ${report.totals.guides}` : '-'}</strong></div>
        <div className="metric"><span>Số tour</span><strong>{report?.totals.tours ?? '-'}</strong></div>
        <div className="metric"><span>Tổng ngày dẫn</span><strong>{report?.totals.daysGuided ?? '-'}</strong></div>
        <div className="metric"><span>Điểm khách chấm TB</span><strong>{report?.totals.averageScore ?? '-'}</strong></div>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>Từ ngày<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label>Đến ngày<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
          <label className="settingsCheckbox"><input type="checkbox" checked={onlyActive} onChange={(event) => setOnlyActive(event.target.checked)} /> Chỉ HDV có lịch trong kỳ</label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" className="secondaryButton" disabled={!rows.length} onClick={exportCsv}><Download size={16} /> Xuất CSV</button>
          <button type="button" disabled={loading} onClick={() => void load()}>{loading ? <Loader2 size={16} /> : <Search size={16} />} Xem báo cáo</button>
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      <section className="panel listPanel">
        <p>Tính các lịch Đang bận, Đã xác nhận, Đang điều hành, Hoàn tất (bỏ lịch Sẵn sàng và Đã hủy). Tỷ lệ = ngày dẫn / {report?.periodDays ?? '-'} ngày trong kỳ. Điểm lấy từ phiếu đánh giá của khách trên các đơn HDV dẫn.</p>
        <div className="fitTableWrap">
          <table className="fitTable compactListTable guideReportTable">
            <thead>
              <tr><th>Hướng dẫn viên</th><th>Ngôn ngữ</th><th>Số tour</th><th>Lịch khác</th><th>Ngày dẫn</th><th>Tỷ lệ</th><th>Lượt khách</th><th>Đánh giá</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.guideId}>
                  <td><strong>{row.fullName}</strong><span>{row.guideCode}{row.phone ? ` · ${row.phone}` : ''}</span></td>
                  <td>{row.languages.join(', ') || '-'}</td>
                  <td>{row.tours}</td>
                  <td>{row.otherSchedules}</td>
                  <td>{row.daysGuided}</td>
                  <td>{row.utilization}%</td>
                  <td>{row.guests}</td>
                  <td>{row.averageScore != null ? <><Star size={13} style={{ verticalAlign: -2, color: '#f59e0b' }} /> {row.averageScore} <span>({row.feedbackCount} phiếu)</span></> : '-'}</td>
                </tr>
              ))}
              {!rows.length ? <tr><td colSpan={8} className="tableEmptyState">{loading ? 'Đang tải…' : 'Không có hướng dẫn viên có lịch trong kỳ.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
