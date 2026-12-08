/** Built-in finance codes (enum values) with their default Vietnamese names. Companies rename or hide them. */
export const FINANCE_CATALOG_DEFAULTS = {
  RECEIPT_TYPE: {
    DEPOSIT: 'Đặt cọc',
    TOUR_PAYMENT: 'Thu tiền tour',
    CUSTOMER_DEBT: 'Thu công nợ khách hàng',
    COLLECT_ON_BEHALF: 'Thu hộ',
    SUPPLIER_FUND_REFUND: 'Nhà cung cấp hoàn quỹ',
    OTHER: 'Thu khác',
  },
  PAYMENT_TYPE: {
    SUPPLIER_PAYMENT: 'Thanh toán nhà cung cấp',
    CUSTOMER_REFUND: 'Hoàn tiền khách hàng',
    COMMISSION: 'Hoa hồng',
    INTERNAL_EXPENSE: 'Chi phí nội bộ',
    SUPPLIER_DEPOSIT: 'Đặt cọc nhà cung cấp',
    ADVANCE: 'Tạm ứng',
    OTHER: 'Chi khác',
  },
  PAYMENT_METHOD: {
    BANK_TRANSFER: 'Chuyển khoản',
    CASH: 'Tiền mặt',
    CARD: 'Thẻ',
    QR: 'QR',
    OFFSET: 'Bù trừ',
    OTHER: 'Khác',
  },
} as const;

/** Codes the app itself writes (order receipts, supplier payments, refunds on cancel): they can be renamed but not switched off. */
export const FINANCE_CATALOG_LOCKED: Record<string, string[]> = {
  RECEIPT_TYPE: ['DEPOSIT', 'TOUR_PAYMENT'],
  PAYMENT_TYPE: ['SUPPLIER_PAYMENT', 'CUSTOMER_REFUND'],
  PAYMENT_METHOD: ['BANK_TRANSFER'],
};

export type FinanceCatalogKind = keyof typeof FINANCE_CATALOG_DEFAULTS;
export const FINANCE_CATALOG_KINDS = Object.keys(FINANCE_CATALOG_DEFAULTS) as FinanceCatalogKind[];

export type FinanceCatalogEntry = { kind: FinanceCatalogKind; code: string; label: string; defaultLabel: string; active: boolean; locked: boolean };
export type StoredCatalogRow = { kind: string; code: string; label: string | null; active: boolean };

/** Every built-in code, in default order, with the company's name and on/off applied. */
export function mergeFinanceCatalog(rows: StoredCatalogRow[]): FinanceCatalogEntry[] {
  return FINANCE_CATALOG_KINDS.flatMap((kind) =>
    Object.entries(FINANCE_CATALOG_DEFAULTS[kind]).map(([code, defaultLabel]) => {
      const row = rows.find((item) => item.kind === kind && item.code === code);
      return { kind, code, label: row?.label?.trim() || defaultLabel, defaultLabel, active: row ? row.active : true, locked: FINANCE_CATALOG_LOCKED[kind].includes(code) };
    }),
  );
}

/** Problems with a proposed catalog: unknown codes, empty kinds. Returns a message or null. */
export function financeCatalogError(items: Array<{ kind: string; code: string; label?: string | null; active: boolean }>) {
  for (const item of items) {
    const defaults = FINANCE_CATALOG_DEFAULTS[item.kind as FinanceCatalogKind] as Record<string, string> | undefined;
    if (!defaults || !(item.code in defaults)) return `Mã ${item.kind}/${item.code} không có trong danh mục`;
    if ((item.label || '').length > 80) return 'Tên danh mục tối đa 80 ký tự';
    if (!item.active && FINANCE_CATALOG_LOCKED[item.kind]?.includes(item.code)) return `"${defaults[item.code]}" được hệ thống dùng tự động, chỉ đổi tên được, không tắt được`;
  }
  const merged = mergeFinanceCatalog(items.map((item) => ({ ...item, label: item.label ?? null })));
  for (const kind of FINANCE_CATALOG_KINDS) {
    if (!merged.some((entry) => entry.kind === kind && entry.active)) return 'Mỗi danh mục phải còn ít nhất một mục đang dùng';
  }
  return null;
}
