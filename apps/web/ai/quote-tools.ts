import { defineTool, failure, type AgentTool } from '@hai2k2000/aiagent';
import { apiGet, can, rowsOf } from './smarttour-api';
import { calculateDraftQuote, costItemAmount, draftPaxTierPrices, type DraftCostItem, type DraftQuote, type QuoteCostType } from './tour-quote-math';
import { costItemSchema, isoDate, itineraryDaySchema, num, readCostItems, readItinerary, text } from './tour-tools';

// Làm tiếp với báo giá ĐÃ LƯU: sửa báo giá, gợi ý lợi nhuận từ lịch sử, chuyển báo giá đã chốt thành đơn.
// Vẫn chỉ đọc API; mọi thay đổi đi qua thẻ nháp để người dùng tự bấm.

const EDITABLE = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'];
const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Nháp',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã chốt',
  REJECTED: 'Từ chối',
  CONVERTED: 'Đã tạo đơn',
  CANCELLED: 'Đã huỷ',
};
const ORDER_TYPES = { landtours: 'Đơn LandTour', 'git-combos': 'Đơn GIT / Combo', 'fit-tours': 'Đơn tour FIT' } as const;

const dateOnly = (value: unknown) => (typeof value === 'string' && value.length >= 10 ? value.slice(0, 10) : '');
const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Báo giá chi tiết từ API thành dạng phiếu nháp, giữ nguyên tiền tệ/tỷ giá từng dòng. */
export function draftFromQuoteDetail(detail: Record<string, unknown>): DraftQuote {
  const costs = Array.isArray(detail.costItems) ? (detail.costItems as Record<string, unknown>[]) : [];
  const days = Array.isArray(detail.itineraries) ? (detail.itineraries as Record<string, unknown>[]) : [];
  const costOrder: Record<string, number> = { COMMON: 0, HOTEL: 1, PRIVATE: 2 };
  return {
    quoteCode: String(detail.quoteCode ?? ''),
    tourCode: String(detail.tourCode ?? ''),
    tourName: text(detail.tourName, 250),
    route: text(detail.route, 250),
    marketGroup: text(detail.marketGroup, 100),
    currency: text(detail.currency, 10) || 'VND',
    exchangeRate: num(detail.exchangeRate) ?? 1,
    departureDate: dateOnly(detail.departureDate),
    returnDate: dateOnly(detail.returnDate),
    customerName: text(detail.customerName, 200),
    customerPhone: text(detail.customerPhone, 30),
    customerEmail: text(detail.customerEmail, 200),
    customerNote: text(detail.customerNote, 4000),
    guideRequirement: text(detail.guideRequirement, 4000),
    adultQty: num(detail.adultQty) ?? 1,
    childQty: num(detail.childQty) ?? 0,
    infantQty: num(detail.infantQty) ?? 0,
    paxTiers: Array.isArray(detail.paxTiers) ? (detail.paxTiers as unknown[]).map((value) => num(value) ?? 0).filter((value) => value > 0) : [],
    profit: num(detail.profit) ?? 0,
    commission: num(detail.commission) ?? 0,
    discount: num(detail.discount) ?? 0,
    childPricePercent: num(detail.childPricePercent) ?? 75,
    infantPricePercent: num(detail.infantPricePercent) ?? 20,
    costItems: costs
      .map((item) => ({
        costType: (['COMMON', 'HOTEL', 'PRIVATE'].includes(String(item.costType)) ? item.costType : 'PRIVATE') as QuoteCostType,
        serviceType: text(item.serviceType, 100),
        description: text(item.description, 500),
        unit: text(item.unit, 50),
        quantity: num(item.quantity) ?? 1,
        serviceCount: num(item.serviceCount) ?? 1,
        paxPerRoom: num(item.paxPerRoom) ?? 1,
        currency: text(item.currency, 10) || 'VND',
        exchangeRate: num(item.exchangeRate) ?? 1,
        unitPrice: num(item.unitPrice) ?? 0,
        vat: num(item.vat) ?? 0,
        note: text(item.note, 500),
        _sort: (costOrder[String(item.costType)] ?? 3) * 10000 + (num(item.sortOrder) ?? 0),
      }))
      .sort((a, b) => a._sort - b._sort)
      .map(({ _sort, ...item }) => item as DraftCostItem),
    itineraries: days
      .map((day, index) => ({ dayNo: num(day.dayNo) ?? index + 1, title: text(day.title, 250), content: text(day.content, 2000) }))
      .sort((a, b) => a.dayNo - b.dayNo),
  };
}

async function loadQuote(user: Parameters<typeof apiGet>[0], id: string) {
  const result = await apiGet(user, `/quotes/tours/${encodeURIComponent(id)}`);
  if (!result.ok) return { error: result.error };
  return { detail: (result.data ?? {}) as Record<string, unknown> };
}

export const quoteTools: AgentTool[] = [
  defineTool({
    name: 'so_sanh_phuong_an_tour',
    description:
      'So sánh 2–4 phương án cho cùng một tour (ví dụ khách sạn 3 sao / 4 sao, xe 29 / 45 chỗ, có / không du thuyền ngủ đêm). Tính giá net, giá bán mỗi khách theo đúng công thức báo giá và hiện bảng so sánh trong khung chat. Dùng khi người dùng phân vân hoặc muốn đưa khách nhiều lựa chọn; người dùng chọn xong thì gọi tao_bao_gia_tour_nhap với phương án đã chọn.',
    properties: {
      ten_tour: { type: 'string' },
      nguoi_lon: { type: 'integer', description: 'Số người lớn để chia chi phí chung.' },
      tre_em: { type: 'integer' },
      em_be: { type: 'integer' },
      moc_so_khach: { type: 'array', items: { type: 'integer' }, description: 'Các mốc số khách, tối đa 6.' },
      loi_nhuan_moi_khach: { type: 'number', description: 'Lãi mỗi khách mặc định cho mọi phương án (VND).' },
      phuong_an: {
        type: 'array',
        description: '2 đến 4 phương án, mỗi phương án ghi ĐỦ các dòng chi phí của nó (không chỉ phần khác nhau).',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ten: { type: 'string', description: 'Tên ngắn, ví dụ "KS 4 sao + du thuyền ngày".' },
            diem_khac: { type: 'string', description: 'Một câu nói điểm khác so với phương án khác.' },
            loi_nhuan_moi_khach: { type: 'number', description: 'Lãi riêng của phương án, bỏ trống = dùng mức chung.' },
            chi_phi: { type: 'array', items: costItemSchema },
          },
          required: ['ten', 'chi_phi'],
        },
      },
    },
    required: ['ten_tour', 'nguoi_lon', 'phuong_an'],
    enabled: (user) => can(user, 'quote.view') || can(user, 'quote.manage'),
    run: (input, ctx) => {
      const options = Array.isArray(input.phuong_an) ? (input.phuong_an as Record<string, unknown>[]) : [];
      if (options.length < 2 || options.length > 4) return failure('Cần từ 2 đến 4 phương án để so sánh.');
      const adultQty = Math.max(1, Math.trunc(num(input.nguoi_lon) ?? 1));
      const childQty = Math.max(0, Math.trunc(num(input.tre_em) ?? 0));
      const infantQty = Math.max(0, Math.trunc(num(input.em_be) ?? 0));
      const tiers = Array.isArray(input.moc_so_khach)
        ? [...new Set(input.moc_so_khach.map((value) => Math.trunc(num(value) ?? 0)).filter((value) => value > 0))].sort((a, b) => a - b).slice(0, 6)
        : [];
      const defaultProfit = Math.max(0, Math.round(num(input.loi_nhuan_moi_khach) ?? 0));
      const rows = [];
      for (const option of options) {
        const name = text(option.ten, 120);
        if (!name) return failure('Mỗi phương án cần tên.');
        const items = readCostItems(option.chi_phi);
        if (typeof items === 'string') return failure(`${name}: ${items}`);
        if (!items.length) return failure(`${name}: chưa có dòng chi phí.`);
        const profit = option.loi_nhuan_moi_khach === undefined ? defaultProfit : Math.max(0, Math.round(num(option.loi_nhuan_moi_khach) ?? 0));
        const quote: DraftQuote = { quoteCode: '', tourCode: '', adultQty, childQty, infantQty, paxTiers: tiers, profit, costItems: items, itineraries: [] };
        const totals = calculateDraftQuote(quote);
        const byGroup = new Map<string, number>();
        for (const item of items) {
          const group = item.serviceType || 'Khác';
          const perPax = item.costType === 'COMMON' ? costItemAmount(item) / totals.totalPax : costItemAmount(item);
          byGroup.set(group, (byGroup.get(group) ?? 0) + perPax);
        }
        rows.push({
          name,
          difference: text(option.diem_khac, 300),
          profit,
          netPrice: totals.netPrice,
          sellingPrice: totals.sellingPrice,
          childSellingPrice: totals.childSellingPrice,
          profitRate: totals.profitRate,
          commonCostTotal: totals.commonCostTotal,
          groups: [...byGroup.entries()].map(([group, amount]) => ({ group, perPax: Math.round(amount) })),
          tierPrices: draftPaxTierPrices(quote),
          estimatedLines: items.filter((item) => /ước tính|uoc tinh/i.test(item.note ?? '')).length,
        });
      }
      const cheapest = Math.min(...rows.map((row) => row.sellingPrice));
      ctx.cards.push({ type: 'tour_options_compare', data: { tourName: text(input.ten_tour, 250), pax: { adultQty, childQty, infantQty }, options: rows } });
      return {
        ok: true,
        note: 'Đã hiện bảng so sánh. Hỏi người dùng chọn phương án nào rồi lập báo giá bằng tao_bao_gia_tour_nhap với đúng các dòng chi phí của phương án đó.',
        phuongAn: rows.map((row) => ({
          ten: row.name,
          giaNet: row.netPrice,
          giaBanNguoiLon: row.sellingPrice,
          chenhSoVoiReNhat: row.sellingPrice - cheapest,
          tyLeLai: row.profitRate,
          soDongGiaUocTinh: row.estimatedLines || undefined,
        })),
      };
    },
  }),
  defineTool({
    name: 'sua_bao_gia_tour_nhap',
    description:
      'Soạn PHIẾU SỬA một báo giá tour ĐÃ LƯU (đổi số khách, lợi nhuận, ngày đi, lịch trình, dòng chi phí...). Hiện thẻ so sánh giá cũ/mới; người dùng tự bấm "Cập nhật báo giá" mới ghi. Chỉ sửa được báo giá Nháp, Chờ duyệt, Đã chốt, Từ chối. Chỉ truyền những gì cần đổi; lich_trinh hoặc chi_phi nếu truyền sẽ THAY TOÀN BỘ danh sách cũ, nên đọc chi_tiet_bao_gia_tour trước và truyền đủ các dòng giữ lại.',
    properties: {
      id: { type: 'string', description: 'id báo giá (từ tim_bao_gia_tour).' },
      ten_tour: { type: 'string' },
      tuyen_diem: { type: 'string' },
      ngay_di: { type: 'string', description: 'YYYY-MM-DD' },
      ngay_ve: { type: 'string', description: 'YYYY-MM-DD' },
      ten_khach: { type: 'string' },
      sdt_khach: { type: 'string' },
      ghi_chu_khach: { type: 'string' },
      nguoi_lon: { type: 'integer' },
      tre_em: { type: 'integer' },
      em_be: { type: 'integer' },
      moc_so_khach: { type: 'array', items: { type: 'integer' } },
      loi_nhuan_moi_khach: { type: 'number', description: 'VND mỗi khách.' },
      hoa_hong_moi_khach: { type: 'number' },
      giam_gia_moi_khach: { type: 'number' },
      lich_trinh: { type: 'array', items: itineraryDaySchema, description: 'Thay toàn bộ lịch trình.' },
      chi_phi: { type: 'array', items: costItemSchema, description: 'Thay toàn bộ dòng chi phí (giá VND).' },
      tom_tat_thay_doi: { type: 'string', description: 'Một câu nói đã đổi gì, hiện trên thẻ.' },
    },
    required: ['id'],
    enabled: (user) => can(user, 'quote.manage'),
    run: async (input, ctx) => {
      const id = text(input.id, 100);
      if (!id) return failure('Thiếu id báo giá.');
      const loaded = await loadQuote(ctx.user, id);
      if (loaded.error) return loaded.error;
      const detail = loaded.detail!;
      const status = String(detail.status ?? '');
      if (!EDITABLE.includes(status)) {
        return failure(`Báo giá ${String(detail.quoteCode ?? '')} đang ở trạng thái "${STATUS_LABEL[status] ?? status}", không sửa được. Có thể tạo báo giá mới bằng tao_bao_gia_tour_nhap.`);
      }
      const before = draftFromQuoteDetail(detail);
      const quote: DraftQuote = { ...before, costItems: [...before.costItems], itineraries: [...before.itineraries] };
      const setText = (key: keyof DraftQuote, value: unknown, max: number) => {
        if (typeof value === 'string') (quote as Record<string, unknown>)[key] = text(value, max);
      };
      setText('tourName', input.ten_tour, 250);
      setText('route', input.tuyen_diem, 250);
      setText('customerName', input.ten_khach, 200);
      setText('customerPhone', input.sdt_khach, 30);
      setText('customerNote', input.ghi_chu_khach, 4000);
      for (const [key, value] of [['departureDate', input.ngay_di], ['returnDate', input.ngay_ve]] as const) {
        if (value === undefined || value === '') continue;
        const date = isoDate(value);
        if (!date) return failure('Ngày cần dạng YYYY-MM-DD.');
        quote[key] = date;
      }
      if (quote.departureDate && quote.returnDate && quote.returnDate < quote.departureDate) return failure('Ngày về đang trước ngày đi.');
      if (input.nguoi_lon !== undefined) quote.adultQty = Math.max(1, Math.trunc(num(input.nguoi_lon) ?? 1));
      if (input.tre_em !== undefined) quote.childQty = Math.max(0, Math.trunc(num(input.tre_em) ?? 0));
      if (input.em_be !== undefined) quote.infantQty = Math.max(0, Math.trunc(num(input.em_be) ?? 0));
      if (input.loi_nhuan_moi_khach !== undefined) quote.profit = Math.max(0, Math.round(num(input.loi_nhuan_moi_khach) ?? 0));
      if (input.hoa_hong_moi_khach !== undefined) quote.commission = Math.max(0, Math.round(num(input.hoa_hong_moi_khach) ?? 0));
      if (input.giam_gia_moi_khach !== undefined) quote.discount = Math.max(0, Math.round(num(input.giam_gia_moi_khach) ?? 0));
      if (Array.isArray(input.moc_so_khach)) {
        quote.paxTiers = [...new Set(input.moc_so_khach.map((value) => Math.trunc(num(value) ?? 0)).filter((value) => value > 0))].sort((a, b) => a - b).slice(0, 12);
      }
      if (input.lich_trinh !== undefined) {
        const days = readItinerary(input.lich_trinh);
        if (typeof days === 'string') return failure(days);
        quote.itineraries = days;
      }
      if (input.chi_phi !== undefined) {
        const items = readCostItems(input.chi_phi);
        if (typeof items === 'string') return failure(items);
        if (!items.length) return failure('Danh sách chi phí mới đang trống; báo giá cần ít nhất một dòng chi phí.');
        quote.costItems = items;
      }
      const oldTotals = calculateDraftQuote(before);
      const totals = calculateDraftQuote(quote);
      ctx.cards.push({
        type: 'tour_quote_update',
        data: {
          id,
          status,
          quote,
          before: { netPrice: oldTotals.netPrice, sellingPrice: oldTotals.sellingPrice, totalPax: oldTotals.totalPax, profit: before.profit ?? 0 },
          summary: text(input.tom_tat_thay_doi, 300),
        },
      });
      return {
        ok: true,
        note: 'Đã hiện phiếu sửa báo giá; chưa ghi cho tới khi người dùng bấm "Cập nhật báo giá".',
        maBaoGia: quote.quoteCode,
        trangThai: STATUS_LABEL[status] ?? status,
        giaBanCu: oldTotals.sellingPrice,
        giaBanMoi: totals.sellingPrice,
        giaNetMoi: totals.netPrice,
        tyLeLoiNhuanMoi: totals.profitRate,
        giaTheoMocSoKhach: quote.paxTiers?.length ? draftPaxTierPrices(quote) : undefined,
        luuY: status === 'APPROVED' ? 'Báo giá này đã chốt; nhắc người dùng xem lại với khách sau khi sửa.' : undefined,
      };
    },
  }),
  defineTool({
    name: 'goi_y_loi_nhuan',
    description:
      'Gợi ý lợi nhuận mỗi khách cho tour đang soạn, dựa trên các báo giá ĐÃ CHỐT hoặc ĐÃ TẠO ĐƠN của tuyến/tour tương tự trong SmartTour (trung vị lãi/khách, tỷ lệ lãi, khoảng thấp–cao). Dùng trước khi điền loi_nhuan_moi_khach nếu người dùng chưa nói mức lãi.',
    properties: {
      tu_khoa: { type: 'string', description: 'Tuyến hoặc tên tour, ví dụ "Hạ Long", "Sapa 3N2Đ".' },
      gia_net_moi_khach: { type: 'number', description: 'Giá net/khách của tour đang soạn (VND), để quy đổi tỷ lệ lãi thành số tiền.' },
    },
    required: ['tu_khoa'],
    enabled: (user) => can(user, 'quote.view'),
    run: async (input, ctx) => {
      const keyword = text(input.tu_khoa, 100);
      if (keyword.length < 2) return failure('Cần tên tuyến hoặc tour để so sánh.');
      const result = await apiGet(ctx.user, '/quotes/tours', { search: keyword, take: 200 });
      if (!result.ok) return result.error;
      const all = rowsOf(result.data);
      const closed = all.filter((row) => ['APPROVED', 'CONVERTED'].includes(String(row.status)));
      const sample = (closed.length >= 2 ? closed : all.filter((row) => String(row.status) !== 'CANCELLED'))
        .map((row) => ({
          maBaoGia: row.quoteCode,
          tenTour: row.tourName,
          trangThai: STATUS_LABEL[String(row.status)] ?? row.status,
          ngayDi: dateOnly(row.departureDate) || undefined,
          soKhach: num(row.totalPax),
          giaNet: Math.round(num(row.netPrice) ?? 0),
          giaBan: Math.round(num(row.sellingPrice) ?? 0),
          laiMoiKhach: Math.round(num(row.profit) ?? 0),
          tyLeLai: Math.round((num(row.profitRate) ?? 0) * 10) / 10,
        }))
        .filter((row) => row.giaBan > 0);
      if (!sample.length) {
        return { soBaoGia: 0, luuY: `Chưa có báo giá nào cho "${keyword}" để so sánh. Hỏi người dùng mức lãi mong muốn (thường 8–15% giá bán với tour nội địa đoàn).` };
      }
      const rates = sample.map((row) => row.tyLeLai);
      const profits = sample.map((row) => row.laiMoiKhach);
      const medianRate = Math.round(median(rates) * 10) / 10;
      const net = num(input.gia_net_moi_khach);
      // profitRate = lãi / giá bán; khi giá bán = net + lãi thì lãi = net × r / (1 − r).
      const suggested = net && medianRate > 0 && medianRate < 90 ? Math.round((net * medianRate) / (100 - medianRate) / 1000) * 1000 : undefined;
      return {
        soBaoGia: sample.length,
        chiDungBaoGiaDaChot: closed.length >= 2,
        trungViTyLeLaiPhanTram: medianRate,
        tyLeLaiThapNhat: Math.min(...rates),
        tyLeLaiCaoNhat: Math.max(...rates),
        trungViLaiMoiKhach: Math.round(median(profits)),
        goiYLaiMoiKhach: suggested,
        viDu: sample.slice(0, 8),
        luuY: closed.length >= 2 ? undefined : 'Chưa đủ báo giá đã chốt, đang dùng cả báo giá nháp/chờ duyệt nên chỉ để tham khảo.',
      };
    },
  }),
  defineTool({
    name: 'chuyen_bao_gia_thanh_don_nhap',
    description:
      'Soạn PHIẾU TẠO ĐƠN HÀNG từ một báo giá tour ĐÃ CHỐT (giống nút "Tạo đơn hàng" ở màn hình Báo giá tour). Người dùng chọn loại đơn, số khách chốt rồi tự bấm "Tạo đơn". Báo giá chưa chốt thì không tạo được.',
    properties: {
      id: { type: 'string', description: 'id báo giá (từ tim_bao_gia_tour).' },
      loai_don: { type: 'string', enum: Object.keys(ORDER_TYPES), description: 'landtours (mặc định), git-combos hoặc fit-tours.' },
      nguoi_lon: { type: 'integer', description: 'Số người lớn chốt, bỏ trống = theo báo giá.' },
      tre_em: { type: 'integer' },
      em_be: { type: 'integer' },
    },
    required: ['id'],
    enabled: (user) => can(user, 'quote.manage') && can(user, 'order.manage'),
    run: async (input, ctx) => {
      const id = text(input.id, 100);
      if (!id) return failure('Thiếu id báo giá.');
      const loaded = await loadQuote(ctx.user, id);
      if (loaded.error) return loaded.error;
      const detail = loaded.detail!;
      const status = String(detail.status ?? '');
      const converted = detail.convertedOrder as { id?: string; systemCode?: string } | null | undefined;
      if (status === 'CONVERTED') return failure(`Báo giá này đã tạo đơn ${converted?.systemCode ?? ''} rồi.`.trim());
      if (status !== 'APPROVED') {
        return failure(`Báo giá đang "${STATUS_LABEL[status] ?? status}". Cần chốt (duyệt) báo giá ở màn hình Báo giá tour trước khi tạo đơn.`);
      }
      const orderType = String(input.loai_don ?? 'landtours') in ORDER_TYPES ? String(input.loai_don ?? 'landtours') : 'landtours';
      const pax = {
        adultQty: Math.max(0, Math.trunc(num(input.nguoi_lon) ?? num(detail.adultQty) ?? 1)),
        childQty: Math.max(0, Math.trunc(num(input.tre_em) ?? num(detail.childQty) ?? 0)),
        infantQty: Math.max(0, Math.trunc(num(input.em_be) ?? num(detail.infantQty) ?? 0)),
      };
      if (pax.adultQty + pax.childQty + pax.infantQty < 1) return failure('Số khách chốt phải có ít nhất 1 khách.');
      ctx.cards.push({
        type: 'quote_convert_draft',
        data: {
          id,
          quoteCode: detail.quoteCode,
          tourName: detail.tourName,
          departureDate: dateOnly(detail.departureDate),
          quotedPax: { adultQty: num(detail.adultQty) ?? 1, childQty: num(detail.childQty) ?? 0, infantQty: num(detail.infantQty) ?? 0 },
          sellingPrice: num(detail.sellingPrice) ?? 0,
          orderType,
          ...pax,
        },
      });
      return { ok: true, note: 'Đã hiện phiếu tạo đơn; đơn chỉ được tạo khi người dùng bấm "Tạo đơn".', loaiDon: ORDER_TYPES[orderType as keyof typeof ORDER_TYPES], ...pax };
    },
  }),
];
