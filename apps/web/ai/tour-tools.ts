import { defineTool, failure, type AgentTool, type AgentUser } from '@hai2k2000/aiagent';
import { apiGet, can, pick, rowsOf, slim } from './smarttour-api';
import { calculateDraftQuote, draftPaxTierPrices, type DraftCostItem, type DraftItinerary, type DraftQuote, type QuoteCostType } from './tour-quote-math';

// Phần trọng tâm: trợ lý soạn tour (lịch trình + chiết tính giá) từ dữ liệu thật của SmartTour,
// rồi đưa ra PHIẾU NHÁP. Người dùng xem, sửa trên thẻ và tự bấm Lưu; trợ lý không tự ghi.

const MAX_DAYS = 60;
const MAX_COST_ITEMS = 80;

export const text = (value: unknown, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export const num = (value: unknown) => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
};
export const isoDate = (value: unknown) => {
  const raw = text(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
};
const code = (value: unknown, max = 50) => text(value, max).toUpperCase().replace(/\s+/g, '-');

export const itineraryDaySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ngay: { type: 'integer', description: 'Ngày thứ mấy, bắt đầu từ 1.' },
    tieu_de: { type: 'string', description: 'Tiêu đề ngắn, ví dụ "Hà Nội – Hạ Long (Ăn trưa, tối)".' },
    noi_dung: { type: 'string', description: 'Chương trình chi tiết trong ngày: Sáng/Trưa/Chiều/Tối, điểm tham quan, bữa ăn, nghỉ đêm ở đâu. Xuống dòng bằng \\n.' },
  },
  required: ['ngay', 'tieu_de', 'noi_dung'],
};

export const costItemSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    loai: {
      type: 'string',
      enum: ['COMMON', 'HOTEL', 'PRIVATE'],
      description: 'COMMON = chi phí chung cả đoàn (xe, HDV, thuyền, phí đoàn), chia đều cho số khách. HOTEL = tiền phòng tính MỖI KHÁCH. PRIVATE = chi phí riêng MỖI KHÁCH (ăn, vé tham quan, bảo hiểm, nước).',
    },
    nhom_dich_vu: { type: 'string', description: 'Ví dụ: Khách sạn, Vận chuyển, Ăn uống, Vé tham quan, Hướng dẫn viên, Bảo hiểm, Khác.' },
    dien_giai: { type: 'string', description: 'Tên dịch vụ cụ thể, ví dụ "Xe 29 chỗ Hà Nội – Hạ Long 2 chiều".' },
    don_vi: { type: 'string', description: 'xe, phòng, suất, vé, người, ngày...' },
    so_luong: { type: 'number', description: 'COMMON: số xe/số HDV... HOTEL/PRIVATE: thường là 1 (mỗi khách).' },
    so_luot: { type: 'number', description: 'Số đêm, số bữa, số ngày, số lượt.' },
    khach_moi_phong: { type: 'number', description: 'Chỉ cho HOTEL: số khách ở chung một phòng (để ghi chú).' },
    don_gia: { type: 'number', description: 'Đơn giá VND. HOTEL = giá phòng/đêm chia số khách mỗi phòng. PRIVATE = giá mỗi khách mỗi lượt. COMMON = giá cả đơn vị (cả xe, cả HDV).' },
    vat: { type: 'number', description: 'Tiền VAT cộng thêm (VND), không phải %. Bỏ trống nếu giá đã gồm VAT.' },
    ghi_chu: { type: 'string', description: 'Nguồn giá: tên + mã NCC trong SmartTour nếu lấy từ tra_gia_dich_vu_ncc, hoặc "giá ước tính" nếu tự ước.' },
  },
  required: ['loai', 'dien_giai', 'so_luong', 'so_luot', 'don_gia'],
};

export function readItinerary(raw: unknown): DraftItinerary[] | string {
  if (!Array.isArray(raw) || !raw.length) return 'Thiếu lịch trình từng ngày.';
  if (raw.length > MAX_DAYS) return `Lịch trình tối đa ${MAX_DAYS} ngày.`;
  const days = raw.map((entry, index) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    return { dayNo: Math.max(1, Math.trunc(num(row.ngay) ?? index + 1)), title: text(row.tieu_de, 250), content: text(row.noi_dung, 2000) };
  });
  if (days.some((day) => day.title.length < 2)) return 'Mỗi ngày cần tiêu đề ít nhất 2 ký tự.';
  const numbers = days.map((day) => day.dayNo);
  if (new Set(numbers).size !== numbers.length) return 'Số thứ tự ngày bị trùng.';
  return days.sort((a, b) => a.dayNo - b.dayNo);
}

export function readCostItems(raw: unknown): DraftCostItem[] | string {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_COST_ITEMS) return `Tối đa ${MAX_COST_ITEMS} dòng chi phí.`;
  const items: DraftCostItem[] = [];
  for (const entry of raw) {
    const row = (entry ?? {}) as Record<string, unknown>;
    const costType = (['COMMON', 'HOTEL', 'PRIVATE'].includes(String(row.loai)) ? row.loai : 'PRIVATE') as QuoteCostType;
    const unitPrice = num(row.don_gia);
    const quantity = num(row.so_luong) ?? 1;
    const serviceCount = num(row.so_luot) ?? 1;
    if (unitPrice === undefined || unitPrice < 0) return `Dòng "${text(row.dien_giai, 80)}" thiếu đơn giá hợp lệ.`;
    if (quantity < 0 || serviceCount < 0) return `Dòng "${text(row.dien_giai, 80)}" có số lượng âm.`;
    items.push({
      costType,
      serviceType: text(row.nhom_dich_vu, 100),
      description: text(row.dien_giai, 500),
      unit: text(row.don_vi, 50),
      quantity,
      serviceCount,
      paxPerRoom: costType === 'HOTEL' ? Math.max(1, num(row.khach_moi_phong) ?? 2) : 1,
      unitPrice: Math.round(unitPrice),
      vat: Math.max(0, Math.round(num(row.vat) ?? 0)),
      note: text(row.ghi_chu, 500),
    });
  }
  return items;
}

const WEEKDAY_NAMES = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const addDaysIso = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const dateKey = (value: unknown) => (typeof value === 'string' && value.length >= 10 ? value.slice(0, 10) : '');

/**
 * Giá/quỹ phòng có áp dụng cho ngày này không: trong khoảng startDate–endDate và đúng loại ngày.
 * Cuối tuần = thứ bảy, chủ nhật (giống màn hình Quỹ phòng). Lễ/cao điểm chưa có lịch ngày lễ nên chỉ xét khoảng ngày.
 */
export function priceAppliesOn(row: { startDate?: unknown; endDate?: unknown; dayType?: unknown }, date: string) {
  const start = dateKey(row.startDate);
  const end = dateKey(row.endDate);
  if (start && date < start) return false;
  if (end && date > end) return false;
  const weekend = [0, 6].includes(weekdayOf(date));
  if (row.dayType === 'WEEKDAY') return !weekend;
  if (row.dayType === 'WEEKEND') return weekend;
  return true;
}

const DAY_TYPE_LABEL: Record<string, string> = { ALL_DAYS: 'Mọi ngày', WEEKDAY: 'Ngày thường', WEEKEND: 'Cuối tuần', HOLIDAY: 'Ngày lễ', PEAK: 'Cao điểm' };
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

const canViewQuotes = (user: AgentUser) => can(user, 'quote.view');
const canViewTours = (user: AgentUser) => can(user, 'tour.view');
const canViewSuppliers = (user: AgentUser) => can(user, 'supplier.view');

export const tourTools: AgentTool[] = [
  defineTool({
    name: 'tim_tour_mau',
    description: 'Tìm tour mẫu (chương trình tour chuẩn có lịch trình từng ngày) theo mã, tên hoặc tuyến điểm. Dùng trước khi soạn tour mới để tái sử dụng lịch trình đã có.',
    properties: { tu_khoa: { type: 'string', description: 'Ví dụ: Hạ Long, Sapa, Phú Quốc. Bỏ trống để xem mới nhất.' } },
    enabled: canViewTours,
    run: async (input, ctx) => {
      const result = await apiGet(ctx.user, '/tour-programs', { search: text(input.tu_khoa, 100), take: 20 });
      if (!result.ok) return result.error;
      const rows = rowsOf(result.data).map((row) => ({
        ...pick(row, ['id', 'code', 'name', 'route', 'durationDays', 'status']),
        soNgayDaCoLichTrinh: Array.isArray(row.itineraryDays) ? row.itineraryDays.length : undefined,
      }));
      return { soLuong: rows.length, tourMau: rows };
    },
  }),
  defineTool({
    name: 'chi_tiet_tour_mau',
    description: 'Xem đầy đủ một tour mẫu kèm lịch trình từng ngày (dùng id từ tim_tour_mau).',
    properties: { id: { type: 'string' } },
    required: ['id'],
    enabled: canViewTours,
    run: async (input, ctx) => {
      const id = text(input.id, 100);
      if (!id) return failure('Thiếu id tour mẫu.');
      const result = await apiGet(ctx.user, `/tour-programs/${encodeURIComponent(id)}`);
      return result.ok ? slim(result.data) ?? {} : result.error;
    },
  }),
  defineTool({
    name: 'tim_bao_gia_tour',
    description: 'Tìm báo giá tour đã làm (mã báo giá, mã tour, tên tour, khách, tuyến). Dùng để tham khảo giá và chi phí tour tương tự trước khi soạn báo giá mới, hoặc khi người dùng hỏi về một báo giá.',
    properties: { tu_khoa: { type: 'string', description: 'Bỏ trống để xem báo giá mới nhất.' } },
    enabled: canViewQuotes,
    run: async (input, ctx) => {
      const keyword = text(input.tu_khoa, 100);
      const result = await apiGet(ctx.user, '/quotes/tours', { search: keyword, take: 20 });
      if (!result.ok) return result.error;
      const rows = rowsOf(result.data).map((row) =>
        pick(row, ['id', 'quoteCode', 'tourCode', 'tourName', 'route', 'customerName', 'departureDate', 'totalPax', 'netPrice', 'sellingPrice', 'profitRate', 'status']),
      );
      return { soLuong: rows.length, baoGia: rows };
    },
  }),
  defineTool({
    name: 'chi_tiet_bao_gia_tour',
    description: 'Xem đầy đủ một báo giá tour: lịch trình, từng dòng chi phí, giá net/bán (dùng id từ tim_bao_gia_tour).',
    properties: { id: { type: 'string' } },
    required: ['id'],
    enabled: canViewQuotes,
    run: async (input, ctx) => {
      const id = text(input.id, 100);
      if (!id) return failure('Thiếu id báo giá.');
      const result = await apiGet(ctx.user, `/quotes/tours/${encodeURIComponent(id)}`);
      return result.ok ? slim(result.data) ?? {} : result.error;
    },
  }),
  defineTool({
    name: 'tra_gia_dich_vu_ncc',
    description:
      'Tra nhà cung cấp đang hoạt động và bảng giá dịch vụ của họ trong SmartTour (giá net = giá mua, giá bán). Dùng khi chiết tính tour để lấy giá thật thay vì ước tính: khách sạn, nhà xe, nhà hàng, vé tham quan, HDV, tàu thuyền...',
    properties: {
      tu_khoa: { type: 'string', description: 'Tên/mã NCC hoặc địa danh trong tên, ví dụ "Hạ Long", "Mường Thanh".' },
      tinh: { type: 'string', description: 'Tỉnh/thành của NCC, ví dụ "Quảng Ninh".' },
      ngay_su_dung: { type: 'string', description: 'YYYY-MM-DD: ngày dùng dịch vụ (ngày đi, hoặc đêm nghỉ khách sạn). Có ngày thì chỉ giữ giá đang hiệu lực ngày đó, đúng ngày thường/cuối tuần.' },
    },
    enabled: canViewSuppliers,
    run: async (input, ctx) => {
      const keyword = text(input.tu_khoa, 100);
      const province = text(input.tinh, 100);
      if (!keyword && !province) return failure('Cần từ khoá hoặc tỉnh/thành để tra NCC.');
      const rawDate = text(input.ngay_su_dung, 10);
      const useDate = isoDate(rawDate);
      if (rawDate && !useDate) return failure('Ngày sử dụng cần dạng YYYY-MM-DD.');
      const result = await apiGet(ctx.user, '/suppliers', { search: keyword, province, status: 'ACTIVE', take: 25 });
      if (!result.ok) return result.error;
      let hiddenByDate = 0;
      const suppliers = rowsOf(result.data).map((row) => {
        const category = row.category as { name?: string } | undefined;
        const services = Array.isArray(row.supplierServices) ? (row.supplierServices as Record<string, unknown>[]) : [];
        return {
          ...pick(row, ['supplierCode', 'name', 'province', 'phone', 'pricePolicy']),
          loai: category?.name,
          dichVu: services
            .filter((service) => !service.deletedAt && (service.status ?? 'ACTIVE') === 'ACTIVE')
            .filter((service) => {
              if (!useDate || priceAppliesOn(service, useDate)) return true;
              hiddenByDate += 1;
              return false;
            })
            .slice(0, 20)
            .map((service) => ({
              ...pick(service, ['sku', 'serviceName', 'startDate', 'endDate', 'note']),
              loaiNgay: DAY_TYPE_LABEL[String(service.dayType ?? 'ALL_DAYS')] ?? service.dayType,
              giaNet: num(service.netPrice),
              giaBan: num(service.sellingPrice),
            })),
        };
      });
      const notes = [
        suppliers.length ? '' : 'Không có NCC khớp; nếu ước tính giá thì ghi rõ "giá ước tính" trong ghi chú dòng chi phí.',
        useDate ? `Đã lọc giá hiệu lực ngày ${useDate} (${WEEKDAY_NAMES[weekdayOf(useDate)]}${[0, 6].includes(weekdayOf(useDate)) ? ', cuối tuần' : ', ngày thường'}); ẩn ${hiddenByDate} mức giá không áp dụng. Giá "Ngày lễ"/"Cao điểm" chỉ đúng khi ngày đó là lễ/cao điểm, hỏi lại người dùng nếu không chắc.` : '',
      ].filter(Boolean);
      return { soLuong: suppliers.length, nhaCungCap: suppliers, luuY: notes.length ? notes.join(' ') : undefined };
    },
  }),
  defineTool({
    name: 'kiem_tra_quy_phong',
    description:
      'Kiểm tra quỹ phòng khách sạn (allotment) còn trống cho các đêm nghỉ: số phòng còn lại, trạng thái bán (đang bán / ngừng bán / khoá COD), giá net và giá bán mỗi đêm. Dùng khi soạn tour có khách sạn để biết còn phòng và lấy giá phòng thật.',
    properties: {
      ngay_nhan_phong: { type: 'string', description: 'YYYY-MM-DD, đêm đầu tiên.' },
      ngay_tra_phong: { type: 'string', description: 'YYYY-MM-DD, ngày trả phòng (đêm cuối là ngày trước đó). Bỏ trống = 1 đêm.' },
      tu_khoa: { type: 'string', description: 'Tên/mã khách sạn hoặc loại phòng để lọc, ví dụ "Mường Thanh", "Deluxe".' },
      so_phong_can: { type: 'integer', description: 'Số phòng cần, để đánh dấu dòng nào đủ phòng.' },
    },
    required: ['ngay_nhan_phong'],
    enabled: canViewSuppliers,
    run: async (input, ctx) => {
      const checkIn = isoDate(input.ngay_nhan_phong);
      if (!checkIn) return failure('Ngày nhận phòng cần dạng YYYY-MM-DD.');
      const checkOut = isoDate(input.ngay_tra_phong) || addDaysIso(checkIn, 1);
      if (checkOut <= checkIn) return failure('Ngày trả phòng phải sau ngày nhận phòng.');
      const nights: string[] = [];
      for (let day = checkIn; day < checkOut && nights.length < 31; day = addDaysIso(day, 1)) nights.push(day);
      const lastNight = nights[nights.length - 1];
      const result = await apiGet(ctx.user, '/suppliers/hotel-allotments/inventory', { startDate: checkIn, endDate: lastNight });
      if (!result.ok) return result.error;
      const keyword = plain(text(input.tu_khoa, 100));
      const need = Math.max(0, Math.trunc(num(input.so_phong_can) ?? 0));
      const rows = (Array.isArray(result.data) ? (result.data as Record<string, unknown>[]) : rowsOf(result.data))
        .filter((row) => {
          if (!keyword) return true;
          const supplier = (row.supplier ?? {}) as Record<string, unknown>;
          return plain(`${supplier.name ?? ''} ${supplier.supplierCode ?? ''} ${row.serviceName ?? ''} ${row.sku ?? ''}`).includes(keyword);
        })
        .map((row) => {
          const supplier = (row.supplier ?? {}) as Record<string, unknown>;
          const coveredNights = nights.filter((night) => priceAppliesOn(row, night));
          const status = String(row.computedStatus ?? row.status ?? '');
          const remaining = num(row.remainingQty) ?? 0;
          const selling = status === 'ACTIVE' && remaining > 0;
          return {
            khachSan: supplier.name,
            maNcc: supplier.supplierCode,
            loaiPhong: row.serviceName,
            sku: row.sku || undefined,
            loaiNgay: DAY_TYPE_LABEL[String(row.dayType ?? 'ALL_DAYS')] ?? row.dayType,
            tuNgay: dateKey(row.startDate) || undefined,
            denNgay: dateKey(row.endDate) || undefined,
            demApDung: coveredNights,
            phongConLai: remaining,
            tongQuy: num(row.allotmentQty),
            trangThai: { ACTIVE: 'Đang bán', STOP_SELL: 'Ngừng bán / hết phòng', COD_LOCKED: 'Trong hạn cut-off, cần hỏi lại khách sạn', INACTIVE: 'Không hoạt động' }[status] ?? status,
            hanCutoffNgay: num(row.cutoffDays),
            giaNetMoiDem: num(row.netCostPerDay),
            giaBanMoiDem: num(row.sellingPricePerDay),
            duPhong: need ? selling && remaining >= need : undefined,
            _order: selling ? 0 : 1,
          };
        })
        .filter((row) => row.demApDung.length > 0)
        .sort((a, b) => a._order - b._order || (b.phongConLai ?? 0) - (a.phongConLai ?? 0))
        .slice(0, 30)
        .map(({ _order, ...row }) => row);
      return {
        dem: nights,
        soDong: rows.length,
        quyPhong: rows,
        luuY: rows.length
          ? 'Một loại phòng có thể có nhiều dòng theo ngày thường/cuối tuần; kiểm tra "demApDung" phủ hết các đêm. Giá phòng là giá cả phòng mỗi đêm; khi đưa vào chiết tính HOTEL thì chia cho số khách mỗi phòng.'
          : 'Không có quỹ phòng cho các đêm này. Có thể tra giá khách sạn bằng tra_gia_dich_vu_ncc rồi báo người dùng cần hỏi phòng trực tiếp.',
      };
    },
  }),
  defineTool({
    name: 'tao_bao_gia_tour_nhap',
    description:
      'Tạo PHIẾU BÁO GIÁ TOUR NHÁP (lịch trình từng ngày + chiết tính chi phí + lợi nhuận) hiện trong khung chat. Người dùng xem, sửa và tự bấm "Lưu báo giá" mới ghi vào SmartTour (trạng thái Nháp). Trả về giá net/giá bán mỗi khách theo đúng công thức của màn hình Báo giá tour để báo lại người dùng. Gọi lại để sửa phiếu.',
    properties: {
      ma_tour: { type: 'string', description: 'Mã tour ngắn, viết hoa, ví dụ "HL-3N2D".' },
      ten_tour: { type: 'string', description: 'Tên tour đầy đủ dấu, ví dụ "Hà Nội – Hạ Long – Ninh Bình 3 ngày 2 đêm".' },
      tuyen_diem: { type: 'string', description: 'Tuyến điểm theo thứ tự, ví dụ "Hà Nội – Hạ Long – Ninh Bình".' },
      thi_truong: { type: 'string', description: 'Thị trường/đối tượng khách: Nội địa, Inbound, Outbound, khách đoàn công ty...' },
      ngay_di: { type: 'string', description: 'YYYY-MM-DD nếu đã biết.' },
      ngay_ve: { type: 'string', description: 'YYYY-MM-DD nếu đã biết.' },
      ten_khach: { type: 'string', description: 'Tên khách/công ty đặt tour nếu có.' },
      sdt_khach: { type: 'string' },
      email_khach: { type: 'string' },
      ghi_chu_khach: { type: 'string', description: 'Yêu cầu riêng của khách.' },
      yeu_cau_hdv: { type: 'string', description: 'Yêu cầu hướng dẫn viên (ngôn ngữ, kinh nghiệm) nếu có.' },
      nguoi_lon: { type: 'integer', description: 'Số người lớn dùng để chia chi phí chung.' },
      tre_em: { type: 'integer' },
      em_be: { type: 'integer' },
      moc_so_khach: { type: 'array', items: { type: 'integer' }, description: 'Các mốc số khách để báo giá theo bậc, ví dụ [15, 20, 25, 30]. Tối đa 12 mốc.' },
      loi_nhuan_moi_khach: { type: 'number', description: 'Lợi nhuận cộng thêm MỖI KHÁCH (VND).' },
      hoa_hong_moi_khach: { type: 'number', description: 'Hoa hồng MỖI KHÁCH (VND), nếu có.' },
      giam_gia_moi_khach: { type: 'number', description: 'Giảm giá MỖI KHÁCH (VND), nếu có.' },
      phan_tram_gia_tre_em: { type: 'number', description: '% giá trẻ em so với người lớn, mặc định 75.' },
      phan_tram_gia_em_be: { type: 'number', description: '% giá em bé, mặc định 20.' },
      lich_trinh: { type: 'array', items: itineraryDaySchema, description: 'Lịch trình từng ngày.' },
      chi_phi: { type: 'array', items: costItemSchema, description: 'Các dòng chiết tính chi phí.' },
    },
    required: ['ma_tour', 'ten_tour', 'nguoi_lon', 'lich_trinh', 'chi_phi'],
    enabled: (user) => can(user, 'quote.manage'),
    run: (input, ctx) => {
      const tourCode = code(input.ma_tour);
      if (tourCode.length < 2) return failure('Mã tour cần ít nhất 2 ký tự.');
      const tourName = text(input.ten_tour, 250);
      if (tourName.length < 2) return failure('Thiếu tên tour.');
      const itineraries = readItinerary(input.lich_trinh);
      if (typeof itineraries === 'string') return failure(itineraries);
      const costItems = readCostItems(input.chi_phi);
      if (typeof costItems === 'string') return failure(costItems);
      if (!costItems.length) return failure('Chưa có dòng chi phí nào; cần chiết tính trước khi lập báo giá.');
      const adultQty = Math.max(1, Math.trunc(num(input.nguoi_lon) ?? 1));
      const departureDate = isoDate(input.ngay_di);
      const returnDate = isoDate(input.ngay_ve);
      if (departureDate && returnDate && returnDate < departureDate) return failure('Ngày về đang trước ngày đi.');
      const email = text(input.email_khach, 200);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failure('Email khách không hợp lệ, bỏ trống hoặc hỏi lại.');
      const tiers = Array.isArray(input.moc_so_khach)
        ? [...new Set(input.moc_so_khach.map((value) => Math.trunc(num(value) ?? 0)).filter((value) => value > 0))].sort((a, b) => a - b).slice(0, 12)
        : [];
      const stamp = ctx.today.replaceAll('-', '').slice(2);
      const quote: DraftQuote = {
        quoteCode: `BG-${tourCode}-${stamp}${Date.now().toString(36).slice(-3).toUpperCase()}`.slice(0, 60),
        tourCode,
        tourName,
        route: text(input.tuyen_diem, 250),
        marketGroup: text(input.thi_truong, 100),
        departureDate,
        returnDate,
        customerName: text(input.ten_khach, 200),
        customerPhone: text(input.sdt_khach, 30),
        customerEmail: email,
        customerNote: text(input.ghi_chu_khach, 2000),
        guideRequirement: text(input.yeu_cau_hdv, 2000),
        adultQty,
        childQty: Math.max(0, Math.trunc(num(input.tre_em) ?? 0)),
        infantQty: Math.max(0, Math.trunc(num(input.em_be) ?? 0)),
        paxTiers: tiers,
        profit: Math.max(0, Math.round(num(input.loi_nhuan_moi_khach) ?? 0)),
        commission: Math.max(0, Math.round(num(input.hoa_hong_moi_khach) ?? 0)),
        discount: Math.max(0, Math.round(num(input.giam_gia_moi_khach) ?? 0)),
        childPricePercent: num(input.phan_tram_gia_tre_em) ?? 75,
        infantPricePercent: num(input.phan_tram_gia_em_be) ?? 20,
        costItems,
        itineraries,
      };
      const totals = calculateDraftQuote(quote);
      const tierPrices = draftPaxTierPrices(quote);
      ctx.cards.push({ type: 'tour_quote_draft', data: { quote, totals, tierPrices } });
      const estimated = costItems.filter((item) => /ước tính|uoc tinh/i.test(item.note ?? '')).length;
      return {
        ok: true,
        note: 'Đã hiện phiếu báo giá nháp; chưa lưu cho tới khi người dùng bấm "Lưu báo giá".',
        maBaoGiaDeXuat: quote.quoteCode,
        tongChiPhiChung: totals.commonCostTotal,
        chiPhiRiengMoiKhach: totals.privateCostTotal,
        giaNetMoiKhach: totals.netPrice,
        giaBanNguoiLon: totals.sellingPrice,
        giaBanTreEm: totals.childSellingPrice,
        giaBanEmBe: totals.infantSellingPrice,
        tyLeLoiNhuanPhanTram: totals.profitRate,
        giaTheoMocSoKhach: tierPrices.length ? tierPrices : undefined,
        soDongGiaUocTinh: estimated || undefined,
      };
    },
  }),
  defineTool({
    name: 'tao_tour_mau_nhap',
    description:
      'Tạo PHIẾU TOUR MẪU NHÁP (chương trình tour chuẩn + lịch trình từng ngày, không có giá) hiện trong khung chat. Người dùng tự bấm "Lưu tour mẫu" mới ghi vào danh mục Tour mẫu. Dùng khi người dùng muốn xây sản phẩm tour để bán nhiều lần, chưa cần báo giá cho khách cụ thể.',
    properties: {
      ma_tour: { type: 'string', description: 'Mã tour mẫu viết hoa, duy nhất, ví dụ "HL-3N2D".' },
      ten_tour: { type: 'string' },
      tuyen_diem: { type: 'string' },
      so_ngay: { type: 'integer', description: 'Tổng số ngày (1-60).' },
      mo_ta: { type: 'string', description: 'Mô tả tổng quan: điểm nổi bật, đối tượng khách, dịch vụ bao gồm/không bao gồm. Tối đa 2000 ký tự.' },
      lich_trinh: { type: 'array', items: itineraryDaySchema },
    },
    required: ['ma_tour', 'ten_tour', 'so_ngay', 'lich_trinh'],
    enabled: (user) => can(user, 'tour.manage'),
    run: (input, ctx) => {
      const tourCode = code(input.ma_tour);
      if (tourCode.length < 2) return failure('Mã tour cần ít nhất 2 ký tự.');
      const name = text(input.ten_tour, 250);
      if (name.length < 2) return failure('Thiếu tên tour.');
      const durationDays = Math.trunc(num(input.so_ngay) ?? 0);
      if (durationDays < 1 || durationDays > MAX_DAYS) return failure(`Số ngày phải từ 1 đến ${MAX_DAYS}.`);
      const days = readItinerary(input.lich_trinh);
      if (typeof days === 'string') return failure(days);
      if (days.some((day) => day.dayNo > durationDays)) return failure(`Lịch trình có ngày vượt quá ${durationDays} ngày của tour.`);
      ctx.cards.push({
        type: 'tour_program_draft',
        data: { program: { code: tourCode, name, route: text(input.tuyen_diem, 250), durationDays, description: text(input.mo_ta, 2000) }, days },
      });
      return { ok: true, note: 'Đã hiện phiếu tour mẫu nháp; chưa lưu cho tới khi người dùng bấm "Lưu tour mẫu".' };
    },
  }),
];
