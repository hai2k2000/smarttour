'use client';
import { useEffect, useState } from 'react';
import styles from './public-departures.module.css';
import { publicCompany as fallbackCompany } from './company';

type StatusFilter = '' | 'UPCOMING' | 'RUNNING' | 'AVAILABLE' | 'FULL';
type Departure = {
  id: string;
  tourCode: string | null;
  name: string;
  route: string | null;
  marketGroup: string | null;
  startDate: string;
  endDate: string | null;
  status: 'UPCOMING' | 'RUNNING';
  publicPrice: string | number | null;
  seatTotal: number;
  seatsLeft: number;
  receiveDeadline?: string | null;
};
type Data = {
  rows: Departure[];
  summary: { all: number; upcoming: number; running: number; available: number; full: number };
  regions: string[];
};
type Filters = { search: string; from: string; region: string; status: StatusFilter; take: string };

const emptyData: Data = { rows: [], summary: { all: 0, upcoming: 0, running: 0, available: 0, full: 0 }, regions: [] };
const initialFilters: Filters = { search: '', from: '', region: '', status: '', take: '50' };
const pageSizes = ['10', '50', '100', '200', '1000'];
const statusTabs: Array<{ value: StatusFilter; label: string; key: keyof Data['summary'] }> = [
  { value: '', label: 'Tất cả', key: 'all' },
  { value: 'UPCOMING', label: 'Sắp chạy', key: 'upcoming' },
  { value: 'RUNNING', label: 'Đang chạy', key: 'running' },
  { value: 'AVAILABLE', label: 'Còn chỗ', key: 'available' },
  { value: 'FULL', label: 'Hết chỗ', key: 'full' },
];

const vnDate = (value?: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '');
const price = (value: Departure['publicPrice']) => (Number(value) > 0 ? Number(value).toLocaleString('vi-VN') + ' đ' : 'Liên hệ');

function rowState(row: Departure) {
  if (row.status === 'RUNNING') return { label: 'Đang chạy', open: false };
  if (row.receiveDeadline && new Date(row.receiveDeadline).getTime() < Date.now()) return { label: 'Hết hạn nhận', open: false };
  if (row.seatTotal > 0 && row.seatsLeft <= 0) return { label: 'Hết chỗ', open: false };
  return { label: 'Đặt chỗ', open: true };
}

export default function PublicDeparturesClient() {
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [data, setData] = useState<Data>(emptyData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [company, setCompany] = useState(fallbackCompany);

  const load = async (next: Filters) => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ take: next.take });
      if (next.search.trim()) query.set('search', next.search.trim());
      if (next.from) query.set('from', `${next.from}T00:00:00+07:00`);
      if (next.region) query.set('region', next.region);
      if (next.status) query.set('status', next.status);
      const response = await fetch('/api/public/departures?' + query.toString(), { cache: 'no-store' });
      if (!response.ok) throw new Error();
      setData((await response.json()) as Data);
      setFilters(next);
    } catch {
      setError('Không tải được lịch khởi hành. Vui lòng thử lại hoặc gọi ' + company.phone + '.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(initialFilters);
    // Settings page values win; blank fields keep the built-in fallback.
    fetch('/api/public/company', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : {}))
      .then((saved: Record<string, unknown>) => setCompany((current) => ({ ...current, ...Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === 'string' && value.trim())) })))
      .catch(() => undefined);
  }, []);

  const apply = (patch: Partial<Filters>) => void load({ ...filters, ...patch });

  return (
    <main className={styles.page}>
      <header className={styles.company}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={company.logoUrl || '/brand/logo-du-nien-travel.png'} alt={'Logo ' + company.name} className={styles.logo} />
        <div>
          <h2>{company.name}</h2>
          <p>Địa chỉ: {company.address}</p>
          <p>
            Điện thoại: <a href={'tel:' + company.phone}>{company.phone}</a> · Email:{' '}
            <a href={'mailto:' + company.email}>{company.email}</a> · Website:{' '}
            <a href={company.website} target="_blank" rel="noreferrer">{company.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>
          </p>
        </div>
      </header>

      <h1 className={styles.title}>Danh sách lịch khởi hành tour</h1>

      <form
        className={styles.filters}
        onSubmit={(event) => {
          event.preventDefault();
          void load(filters);
        }}
      >
        <label>
          Tìm kiếm
          <input placeholder="Tên tour, hành trình, mã tour" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
        </label>
        <label>
          Khởi hành từ ngày
          <input type="date" value={filters.from} onChange={(event) => apply({ from: event.target.value })} />
        </label>
        <label>
          Số lượng
          <select value={filters.take} onChange={(event) => apply({ take: event.target.value })}>
            {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <button type="submit" disabled={loading}>Tìm</button>
      </form>

      {data.regions.length ? (
        <nav className={styles.chips} aria-label="Lọc theo vùng">
          {['', ...data.regions].map((region) => (
            <button key={region || 'all'} type="button" aria-pressed={filters.region === region} className={filters.region === region ? styles.chipActive : styles.chip} onClick={() => apply({ region })}>
              {region || 'Tất cả vùng'}
            </button>
          ))}
        </nav>
      ) : null}

      <nav className={styles.tabs} aria-label="Lọc theo trạng thái">
        {statusTabs.map((tab) => (
          <button key={tab.key} type="button" aria-pressed={filters.status === tab.value} className={filters.status === tab.value ? styles.tabActive : styles.tab} onClick={() => apply({ status: tab.value })}>
            {tab.label} ({data.summary[tab.key]})
          </button>
        ))}
      </nav>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>STT</th>
              <th>Hành trình</th>
              <th>Ngày khởi hành</th>
              <th>Ngày về</th>
              <th className={styles.num}>Giá / khách</th>
              <th className={styles.num}>Số chỗ còn</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, index) => {
              const state = rowState(row);
              return (
                <tr key={row.id}>
                  <td>{index + 1}</td>
                  <td>
                    <strong>{row.name}</strong>
                    {row.route && row.route !== row.name ? <div className={styles.muted}>{row.route}</div> : null}
                    {row.marketGroup ? <div className={styles.muted}>{row.marketGroup}</div> : null}
                  </td>
                  <td>{vnDate(row.startDate)}</td>
                  <td>{vnDate(row.endDate)}</td>
                  <td className={styles.num}>{price(row.publicPrice)}</td>
                  <td className={styles.num}>{row.seatTotal > 0 ? row.seatsLeft : 'Còn nhận'}</td>
                  <td>
                    {state.open ? (
                      <a className={styles.book} href={'tel:' + company.phone}>{state.label}</a>
                    ) : (
                      <span className={styles.closed}>{state.label}</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!data.rows.length ? (
              <tr>
                <td colSpan={7} className={styles.empty}>{loading ? 'Đang tải…' : 'Hiện chưa có lịch khởi hành phù hợp.'}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <a className={styles.call} href={'tel:' + company.phone} aria-label={'Gọi ' + company.phone}>
        Gọi đặt tour: {company.phone}
      </a>
    </main>
  );
}
