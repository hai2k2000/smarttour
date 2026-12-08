'use client';

export type OrderListBucket = '' | 'UPCOMING' | 'RUNNING' | 'COMPLETED' | 'CANCELLED' | 'UNPAID' | 'UNPAID_COST';
export type OrderListSummary = Record<'all' | 'upcoming' | 'running' | 'completed' | 'cancelled' | 'unpaid' | 'unpaidCost', number>;

const TABS: Array<{ value: OrderListBucket; label: string; key: keyof OrderListSummary }> = [
  { value: '', label: 'Tất cả', key: 'all' },
  { value: 'UPCOMING', label: 'Sắp chạy', key: 'upcoming' },
  { value: 'RUNNING', label: 'Đang chạy', key: 'running' },
  { value: 'COMPLETED', label: 'Hoàn thành', key: 'completed' },
  { value: 'CANCELLED', label: 'Hủy', key: 'cancelled' },
  { value: 'UNPAID', label: 'Chưa thu hết', key: 'unpaid' },
  { value: 'UNPAID_COST', label: 'Chưa chi hết', key: 'unpaidCost' },
];

/** Status tabs with counts above an order list (TourKit list counters). */
export default function OrderListTabs({ value, summary, onChange }: { value: OrderListBucket; summary: OrderListSummary | null; onChange(value: OrderListBucket): void }) {
  return (
    <div className="orderListTabs" role="tablist" aria-label="Lọc đơn theo trạng thái">
      {TABS.map((tab) => (
        <button key={tab.key} type="button" role="tab" aria-selected={value === tab.value} className={value === tab.value ? 'orderListTab orderListTabActive' : 'orderListTab'} onClick={() => onChange(tab.value)}>
          {tab.label}
          <span className="orderListTabCount">{summary ? summary[tab.key] : '…'}</span>
        </button>
      ))}
    </div>
  );
}
