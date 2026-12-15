'use client';

import { LogIn, LogOut } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';

type AttendanceRecord = { id: string; workDate: string; checkInAt?: string | null; checkOutAt?: string | null; note?: string | null };
type MineResponse = { month: string; today: string; todayRecord: AttendanceRecord | null; records: AttendanceRecord[] };
type TeamResponse = { month: string; users: Array<{ id: string; name: string; username?: string | null; branch?: string | null; department?: string | null; attendanceRecords: AttendanceRecord[] }> };

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

export default function AttendanceClient({ canViewTeam }: { canViewTeam: boolean }) {
  const [month, setMonth] = useState('');
  const [mine, setMine] = useState<MineResponse | null>(null);
  const [team, setTeam] = useState<TeamResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async (target: string) => {
    const query = target ? `?month=${target}` : '';
    const response = await authFetch(`${API_URL}/api/attendance/me${query}`, { headers: authHeaders() });
    if (!response.ok) return setMessage('Chưa tải được dữ liệu chấm công.');
    const body = (await response.json()) as MineResponse;
    setMine(body);
    if (!target) setMonth(body.month);
    if (canViewTeam) {
      const teamResponse = await authFetch(`${API_URL}/api/attendance/team?month=${body.month}`, { headers: authHeaders() });
      setTeam(teamResponse.ok ? ((await teamResponse.json()) as TeamResponse) : null);
    }
  }, [canViewTeam]);

  useEffect(() => { void load(''); }, [load]);

  async function punch(kind: 'check-in' | 'check-out') {
    setBusy(true);
    setMessage('');
    try {
      const response = await authFetch(`${API_URL}/api/attendance/${kind}`, { method: 'POST', headers: authJsonHeaders(), body: '{}' });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setMessage(typeof body?.message === 'string' ? body.message : 'Chấm công chưa thành công, thử lại sau.');
        return;
      }
      setMessage(kind === 'check-in' ? 'Đã chấm công vào ca.' : 'Đã chấm công ra ca.');
      await load(month);
    } finally {
      setBusy(false);
    }
  }

  const today = mine?.todayRecord;

  return (
    <div className="attendanceLayout">
      <section className="panel attendanceToday">
        <h2>Hôm nay {mine ? viDate(mine.today) : ''}</h2>
        <dl className="workspaceInfoList">
          <div><dt>Vào ca</dt><dd>{time(today?.checkInAt) || 'Chưa chấm'}</dd></div>
          <div><dt>Ra ca</dt><dd>{time(today?.checkOutAt) || 'Chưa chấm'}</dd></div>
          <div><dt>Số giờ</dt><dd>{hours(today) || '-'}</dd></div>
        </dl>
        <div className="attendanceActions">
          <button type="button" onClick={() => void punch('check-in')} disabled={busy || !mine || Boolean(today?.checkInAt)}><LogIn size={16} /> Vào ca</button>
          <button type="button" className="secondaryButton" onClick={() => void punch('check-out')} disabled={busy || !today?.checkInAt}><LogOut size={16} /> {today?.checkOutAt ? 'Cập nhật giờ ra' : 'Ra ca'}</button>
        </div>
        {message ? <p className="mutedText" role="status">{message}</p> : null}
      </section>

      <section className="panel">
        <div className="sectionHeader">
          <h2>Bảng công của tôi</h2>
          <label className="attendanceMonth">Tháng<input type="month" value={month} onChange={(event) => { setMonth(event.target.value); void load(event.target.value); }} /></label>
        </div>
        <p className="mutedText">{mine?.records.length || 0} ngày có chấm công · tổng {totalHours(mine?.records || [])} giờ</p>
        <div className="fitTableWrap compactListTableWrap">
          <table className="fitTable compactListTable">
            <thead><tr><th>Ngày</th><th>Vào ca</th><th>Ra ca</th><th className="num">Số giờ</th></tr></thead>
            <tbody>
              {(mine?.records || []).map((row) => (
                <tr key={row.id}><td>{viDate(row.workDate)}</td><td>{time(row.checkInAt) || '-'}</td><td>{time(row.checkOutAt) || '-'}</td><td className="num">{hours(row) || '-'}</td></tr>
              ))}
              {!mine?.records.length ? <tr><td colSpan={4} className="tableEmptyState">Chưa có ngày chấm công trong tháng.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>

      {canViewTeam && team ? (
        <section className="panel attendanceTeam">
          <h2>Bảng công nhân viên tháng {team.month.slice(5)}/{team.month.slice(0, 4)}</h2>
          <div className="fitTableWrap compactListTableWrap">
            <table className="fitTable compactListTable">
              <thead><tr><th>Nhân viên</th><th>Phòng ban</th><th className="num">Số ngày công</th><th className="num">Tổng giờ</th><th>Hôm nay</th></tr></thead>
              <tbody>
                {team.users.map((row) => {
                  const todayRow = row.attendanceRecords.find((record) => record.workDate === mine?.today);
                  return (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td>{[row.branch, row.department].filter(Boolean).join(' · ') || '-'}</td>
                      <td className="num">{row.attendanceRecords.filter((record) => record.checkInAt).length}</td>
                      <td className="num">{totalHours(row.attendanceRecords)}</td>
                      <td>{todayRow?.checkInAt ? `${time(todayRow.checkInAt)}${todayRow.checkOutAt ? ` – ${time(todayRow.checkOutAt)}` : ''}` : <span className="mutedText">Chưa chấm</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function time(value?: string | null) {
  return value ? new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '';
}

function viDate(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function hoursValue(row?: AttendanceRecord | null) {
  if (!row?.checkInAt || !row.checkOutAt) return 0;
  return Math.max(0, (new Date(row.checkOutAt).getTime() - new Date(row.checkInAt).getTime()) / 3_600_000);
}

function hours(row?: AttendanceRecord | null) {
  const value = hoursValue(row);
  return value ? value.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) : '';
}

function totalHours(rows: AttendanceRecord[]) {
  return rows.reduce((sum, row) => sum + hoursValue(row), 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
}
