import { defineTool, failure, type AgentTool } from '@hai2k2000/aiagent';
import { orderRouteByType } from '../app/orders/order-config';
import { apiGet, can, pick, rowsOf } from './smarttour-api';

// Các chức năng trợ lý chung của phần mềm: tra đơn hàng, lịch khởi hành, khách hàng, NCC, thông báo.
// Chỉ đọc, qua API SmartTour với quyền của người đang chat.

const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isoDate = (value: unknown) => {
  const raw = text(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
};

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const ORDER_TYPES = Object.keys(orderRouteByType);
const ORDER_STATUSES = ['DRAFT', 'UPCOMING', 'RUNNING', 'COMPLETED', 'SETTLED', 'CANCELLED'];

const orderFilters = {
  tu_khoa: { type: 'string', description: 'Mã đơn, mã tour, tên tour, tên hoặc SĐT khách.' },
  loai_don: { type: 'string', enum: ORDER_TYPES, description: 'FIT_TOUR khách lẻ, GIT_COMBO tour đoàn/combo, LANDTOUR, HOTEL_BOOKING, FLIGHT_ORDER, GROUP_FLIGHT, SINGLE_SERVICE, VISA_ORDER.' },
  trang_thai: { type: 'string', enum: ORDER_STATUSES },
  khoi_hanh_tu: { type: 'string', description: 'YYYY-MM-DD' },
  khoi_hanh_den: { type: 'string', description: 'YYYY-MM-DD' },
  con_no: { type: 'boolean', description: 'true = chỉ đơn khách còn nợ.' },
};

function orderQuery(input: Record<string, unknown>) {
  return {
    search: text(input.tu_khoa, 100),
    type: ORDER_TYPES.includes(String(input.loai_don)) ? String(input.loai_don) : undefined,
    status: ORDER_STATUSES.includes(String(input.trang_thai)) ? String(input.trang_thai) : undefined,
    startFrom: isoDate(input.khoi_hanh_tu),
    startTo: isoDate(input.khoi_hanh_den),
    hasDebt: input.con_no === true ? 'true' : undefined,
  };
}

export const generalTools: AgentTool[] = [
  defineTool({
    name: 'tong_quan_don_hang',
    description: 'Số liệu tổng hợp đơn hàng theo bộ lọc: tổng đơn, sắp chạy, đang chạy, hoàn thành, huỷ, chưa thu/chưa chi, doanh thu, chi phí, lợi nhuận.',
    properties: orderFilters,
    enabled: (user) => can(user, 'order.view'),
    run: async (input, ctx) => {
      const result = await apiGet(ctx.user, '/order-center/dashboard', orderQuery(input));
      return result.ok ? result.data ?? {} : result.error;
    },
  }),
  defineTool({
    name: 'tim_don_hang',
    description: 'Tìm đơn hàng/tour đã bán (mọi loại đơn) theo mã, khách, ngày khởi hành, trạng thái, công nợ. Trả tối đa 30 đơn kèm đường dẫn mở đơn.',
    properties: orderFilters,
    enabled: (user) => can(user, 'order.view'),
    run: async (input, ctx) => {
      const result = await apiGet(ctx.user, '/order-center', { ...orderQuery(input), take: 30, compact: 'true' });
      if (!result.ok) return result.error;
      const rows = rowsOf(result.data).map((row) => ({
        ...pick(row, ['systemCode', 'type', 'name', 'tourCode', 'customerName', 'startDate', 'endDate', 'status', 'paymentStatus', 'adultQty', 'childQty', 'totalRevenue', 'remainingRevenue', 'totalCost', 'remainingCost', 'profit', 'operatorOwner']),
        link: row.id && orderRouteByType[String(row.type)] ? `/orders/${orderRouteByType[String(row.type)]}?open=${encodeURIComponent(String(row.id))}` : undefined,
      }));
      return { soLuong: rows.length, donHang: rows };
    },
  }),
  defineTool({
    name: 'lich_khoi_hanh',
    description: 'Lịch khởi hành các đoàn trong khoảng ngày (mặc định 14 ngày tới): mã đơn, tên tour, ngày đi/về, số khách, điều hành phụ trách.',
    properties: {
      tu_ngay: { type: 'string', description: 'YYYY-MM-DD, mặc định hôm nay.' },
      den_ngay: { type: 'string', description: 'YYYY-MM-DD, mặc định 14 ngày sau.' },
      tu_khoa: { type: 'string' },
    },
    enabled: (user) => can(user, 'order.view'),
    run: async (input, ctx) => {
      const from = isoDate(input.tu_ngay) ?? ctx.today;
      const to = isoDate(input.den_ngay) ?? new Date(Date.parse(`${from}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
      const result = await apiGet<{ summary?: unknown; rows?: Record<string, unknown>[] }>(ctx.user, '/order-center/departures', { startFrom: from, startTo: to, search: text(input.tu_khoa, 100), take: 60 });
      if (!result.ok) return result.error;
      const rows = rowsOf(result.data).map((row) => pick(row, ['systemCode', 'type', 'name', 'tourCode', 'startDate', 'endDate', 'status', 'adultQty', 'childQty', 'customerName', 'operatorOwner', 'branch']));
      return { tuNgay: from, denNgay: to, tongHop: result.data?.summary, doan: rows };
    },
  }),
  defineTool({
    name: 'tim_khach_hang',
    description: 'Tìm khách hàng trong CRM theo tên, SĐT, mã, email.',
    properties: { tu_khoa: { type: 'string' } },
    required: ['tu_khoa'],
    enabled: (user) => can(user, 'customer.view'),
    run: async (input, ctx) => {
      const keyword = text(input.tu_khoa, 100);
      if (keyword.length < 2) return failure('Từ khoá cần ít nhất 2 ký tự.');
      const result = await apiGet(ctx.user, '/customers', { search: keyword, take: 15 });
      if (!result.ok) return result.error;
      const rows = rowsOf(result.data).map((row) => pick(row, ['code', 'fullName', 'phone', 'email', 'kind', 'province', 'status', 'owner', 'totalRevenue', 'totalDebt', 'lastOrderAt']));
      return { soLuong: rows.length, khachHang: rows };
    },
  }),
  defineTool({
    name: 'tim_nha_cung_cap',
    description: 'Tìm nhà cung cấp (khách sạn, nhà xe, nhà hàng, vé, HDV...) theo tên/mã/tỉnh, kèm người liên hệ. Muốn xem bảng giá dịch vụ thì dùng tra_gia_dich_vu_ncc.',
    properties: { tu_khoa: { type: 'string' }, tinh: { type: 'string' } },
    enabled: (user) => can(user, 'supplier.view'),
    run: async (input, ctx) => {
      const result = await apiGet(ctx.user, '/suppliers', { search: text(input.tu_khoa, 100), province: text(input.tinh, 100), take: 20 });
      if (!result.ok) return result.error;
      const rows = rowsOf(result.data).map((row) => ({
        ...pick(row, ['supplierCode', 'name', 'province', 'address', 'contactPerson', 'phone', 'email', 'rating', 'status', 'pricePolicy']),
        loai: (row.category as { name?: string } | undefined)?.name,
        soDichVu: Array.isArray(row.supplierServices) ? row.supplierServices.length : undefined,
      }));
      return { soLuong: rows.length, nhaCungCap: rows };
    },
  }),
  defineTool({
    name: 'thong_bao_cua_toi',
    description: 'Thông báo và việc đang chờ người dùng: phiếu thu/chi chờ duyệt, booking khách sạn chờ duyệt, hạn vé đoàn, giấy tờ HDV sắp hết hạn, nhắc tên trong báo giá.',
    run: async (_input, ctx) => {
      const result = await apiGet<{ items?: Record<string, unknown>[]; unread?: number; alerts?: unknown[]; alertTotal?: number }>(ctx.user, '/notifications');
      if (!result.ok) return result.error;
      return {
        chuaDoc: result.data.unread,
        canhBao: result.data.alerts,
        thongBao: (result.data.items ?? []).slice(0, 15).map((item) => pick(item, ['title', 'body', 'message', 'link', 'readAt', 'createdAt'])),
      };
    },
  }),
  defineTool({
    name: 'soan_email_nhap',
    description:
      'Soạn EMAIL NHÁP gửi khách hàng, nhà cung cấp hoặc nội bộ (gửi báo giá, xác nhận dịch vụ, đặt phòng/xe với NCC, nhắc thanh toán, cảm ơn sau tour). Hiện thẻ để người dùng sửa, sao chép hoặc mở bằng ứng dụng email của họ; trợ lý không tự gửi. Địa chỉ email chỉ lấy từ dữ liệu SmartTour (khách hàng, NCC, báo giá) hoặc người dùng đưa, không tự bịa; không có thì để trống.',
    properties: {
      loai: { type: 'string', enum: ['khach_hang', 'nha_cung_cap', 'noi_bo'] },
      gui_den: { type: 'array', items: { type: 'string' }, description: 'Email người nhận (tối đa 10).' },
      cc: { type: 'array', items: { type: 'string' } },
      tieu_de: { type: 'string' },
      noi_dung: { type: 'string', description: 'Thư hoàn chỉnh bằng văn bản thường (không Markdown): chào, nội dung chính, đề nghị/hạn trả lời, ký tên người dùng và AI Tour. Xuống dòng bằng \\n.' },
      lien_quan: { type: 'string', description: 'Mã báo giá/đơn/NCC liên quan, hiện trên thẻ để đối chiếu.' },
    },
    required: ['loai', 'tieu_de', 'noi_dung'],
    run: (input, ctx) => {
      const emails = (value: unknown) => (Array.isArray(value) ? value.map((item) => text(item, 254).toLowerCase()).filter(Boolean) : []);
      const to = emails(input.gui_den);
      const cc = emails(input.cc);
      const bad = [...to, ...cc].filter((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
      if (bad.length) return failure(`Email không hợp lệ: ${bad.join(', ')}. Bỏ đi hoặc hỏi lại người dùng.`);
      if (to.length + cc.length > 10) return failure('Tối đa 10 người nhận.');
      const subject = text(input.tieu_de, 200);
      const body = typeof input.noi_dung === 'string' ? input.noi_dung.trim().slice(0, 8000) : '';
      if (subject.length < 3 || body.length < 10) return failure('Thiếu tiêu đề hoặc nội dung email.');
      const kind = ['khach_hang', 'nha_cung_cap', 'noi_bo'].includes(String(input.loai)) ? String(input.loai) : 'khach_hang';
      ctx.cards.push({ type: 'email_draft', data: { kind, to, cc, subject, body, related: text(input.lien_quan, 100) } });
      return { ok: true, note: 'Đã hiện email nháp. Người dùng tự sửa rồi sao chép hoặc mở ứng dụng email để gửi; không nói là đã gửi.', thieuNguoiNhan: to.length ? undefined : true };
    },
  }),
  defineTool({
    name: 'ban_tin_hom_nay',
    description:
      'Bản tin đầu ngày của người dùng: đoàn khởi hành hôm nay và vài ngày tới, đơn sắp chạy mà khách còn nợ, báo giá chờ duyệt / đã chốt chưa tạo đơn / nháp sắp tới ngày đi, thông báo và cảnh báo chưa xử lý. Dùng khi người dùng chào buổi sáng, hỏi "hôm nay có gì", "việc cần làm", "bản tin".',
    properties: { so_ngay_toi: { type: 'integer', description: 'Xem trước bao nhiêu ngày, mặc định 3, tối đa 14.' } },
    run: async (input, ctx) => {
      const days = Math.min(14, Math.max(1, Math.trunc(Number(input.so_ngay_toi) || 3)));
      const until = addDays(ctx.today, days);
      const user = ctx.user;
      const [departures, debts, quotes, notes] = await Promise.all([
        can(user, 'order.view') ? apiGet<{ summary?: unknown }>(user, '/order-center/departures', { startFrom: ctx.today, startTo: until, take: 40 }) : null,
        can(user, 'order.view') ? apiGet(user, '/order-center', { startFrom: ctx.today, startTo: addDays(ctx.today, 7), hasDebt: 'true', take: 20, compact: 'true' }) : null,
        can(user, 'quote.view') ? apiGet(user, '/quotes/tours', { take: 200 }) : null,
        apiGet<{ items?: Record<string, unknown>[]; unread?: number; alerts?: unknown[]; alertTotal?: number }>(user, '/notifications'),
      ]);
      const brief: Record<string, unknown> = { homNay: ctx.today, xemDen: until };
      if (departures) {
        brief.doanKhoiHanh = departures.ok
          ? rowsOf(departures.data).map((row) => ({
              ...pick(row, ['systemCode', 'name', 'startDate', 'endDate', 'status', 'adultQty', 'childQty', 'customerName', 'operatorOwner']),
              link: row.id && orderRouteByType[String(row.type)] ? `/orders/${orderRouteByType[String(row.type)]}?open=${encodeURIComponent(String(row.id))}` : undefined,
            }))
          : departures.error.content;
      }
      if (debts) {
        brief.donSapChayConNo = debts.ok
          ? rowsOf(debts.data).map((row) => ({
              ...pick(row, ['systemCode', 'name', 'customerName', 'startDate', 'remainingRevenue']),
              link: row.id && orderRouteByType[String(row.type)] ? `/orders/${orderRouteByType[String(row.type)]}?open=${encodeURIComponent(String(row.id))}` : undefined,
            }))
          : debts.error.content;
      }
      if (quotes) {
        if (quotes.ok) {
          const rows = rowsOf(quotes.data);
          const brief2 = (row: Record<string, unknown>) => ({ ...pick(row, ['quoteCode', 'tourName', 'customerName', 'departureDate', 'sellingPrice']), link: `/quotes/tours?open=${encodeURIComponent(String(row.id))}` });
          const soon = addDays(ctx.today, 14);
          brief.baoGiaChoDuyet = rows.filter((row) => row.status === 'PENDING').slice(0, 10).map(brief2);
          brief.baoGiaDaChotChuaTaoDon = rows.filter((row) => row.status === 'APPROVED').slice(0, 10).map(brief2);
          brief.baoGiaNhapSapToiNgayDi = rows
            .filter((row) => row.status === 'DRAFT' && typeof row.departureDate === 'string' && row.departureDate.slice(0, 10) >= ctx.today && row.departureDate.slice(0, 10) <= soon)
            .slice(0, 10)
            .map(brief2);
        } else brief.baoGia = quotes.error.content;
      }
      if (notes.ok) {
        brief.thongBaoChuaDoc = notes.data.unread;
        brief.canhBao = (notes.data.alerts ?? []).slice(0, 10);
        brief.thongBaoMoi = (notes.data.items ?? []).filter((item) => !item.readAt).slice(0, 8).map((item) => pick(item, ['title', 'body', 'message', 'link', 'createdAt']));
      }
      brief.cachTraLoi = 'Viết bản tin ngắn theo thứ tự việc gấp: đoàn đi hôm nay/ngày mai, khách còn nợ sắp đi, báo giá cần duyệt hoặc cần tạo đơn, cảnh báo. Mỗi mục một dòng, có đường dẫn mở. Mục trống thì bỏ qua.';
      return brief;
    },
  }),
];
