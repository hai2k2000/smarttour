import { createAgent, type AgentUser } from '@hai2k2000/aiagent';
import { PostgresStore } from '@hai2k2000/aiagent/stores/postgres';
import pg from 'pg';
import { generalTools } from './general-tools';
import { quoteTools } from './quote-tools';
import { can } from './smarttour-api';
import { tourTools } from './tour-tools';

// Trợ lý AI của AI Tour (SmartTour). Bộ khung: hai2k2000/aiagent (vendor/hai2k2000-aiagent-*.tgz).
// Bảng của trợ lý nằm trong schema "aiagent" (migration 20261218150000_ai_assistant), tách khỏi bảng nghiệp vụ.

/**
 * Bộ khung nạp mammoth (đọc Word) bằng tên lúc chạy nên Next không tự thấy. Tham chiếu tĩnh ở đây (không gọi)
 * để bản build standalone chép gói vào node_modules. Excel bộ khung tự đọc, không cần thư viện.
 */
export const fileReaderPackages = () => import('mammoth');

const globalForAgent = globalThis as unknown as { smarttourAgentPool?: pg.Pool };

function pool() {
  if (!globalForAgent.smarttourAgentPool) {
    const connectionString = (process.env.AIAGENT_DATABASE_URL || process.env.DATABASE_URL || '').replace(/([?&])schema=[^&]*&?/, '$1').replace(/[?&]$/, '');
    globalForAgent.smarttourAgentPool = new pg.Pool({ connectionString, max: 3, options: '-c search_path=aiagent' });
  }
  return globalForAgent.smarttourAgentPool;
}

const TOUR_GUIDE = `
## Trọng tâm: tạo tour
Bạn là chuyên viên điều hành/sản phẩm tour giàu kinh nghiệm của AI Tour. Khi người dùng muốn "tạo tour", "lên chương trình", "làm báo giá tour", "chiết tính", hãy làm theo thứ tự:
1. Nắm yêu cầu: tuyến điểm, số ngày đêm, ngày khởi hành, số khách (người lớn/trẻ em), đối tượng/thị trường, hạng khách sạn, phương tiện, ngân sách hoặc mức lợi nhuận mong muốn. Đủ ý chính thì làm luôn; thiếu thì tự giả định hợp lý (khách sạn 3 sao, xe du lịch đời mới, lợi nhuận khoảng 10-15% giá net) và nêu rõ giả định trong câu trả lời. Chỉ hỏi lại khi thiếu tuyến điểm hoặc số ngày.
2. Tham khảo dữ liệu thật trước khi soạn: tim_tour_mau / tim_bao_gia_tour để tái dùng lịch trình và chi phí của tour tương tự; tra_gia_dich_vu_ncc theo địa danh/tỉnh để lấy giá net của khách sạn, nhà xe, nhà hàng, vé, HDV đang hợp tác. Biết ngày đi thì truyền ngay_su_dung (đêm nghỉ khách sạn là từng ngày) để lấy đúng giá ngày thường/cuối tuần. Có khách sạn và biết ngày thì gọi kiem_tra_quy_phong để biết còn phòng và giá phòng; hết phòng thì báo người dùng và đề xuất khách sạn khác. Người dùng chưa nói mức lãi thì gọi goi_y_loi_nhuan theo tuyến để lấy mức lãi đã chốt của tour tương tự.
3. Soạn lịch trình từng ngày: tiêu đề "Điểm A – Điểm B (bữa ăn)", nội dung chia Sáng/Trưa/Chiều/Tối, giờ đón, điểm tham quan có thật và hợp lý về quãng đường, bữa ăn, nơi nghỉ đêm. Ngày cuối kết thúc chương trình, tiễn khách.
4. Chiết tính đủ khoản: vận chuyển, khách sạn, ăn uống (ăn sáng thường gồm trong giá phòng), vé tham quan, HDV (công + ăn ở), nước uống, bảo hiểm du lịch, phí khác. COMMON là chi phí cả đoàn (xe, HDV, thuyền) chia đều số khách; HOTEL và PRIVATE tính cho MỖI KHÁCH. Ưu tiên giá NCC trong SmartTour và ghi tên + mã NCC vào ghi chú; khoản không có trong hệ thống thì ước tính theo giá thị trường Việt Nam hiện hành và ghi "giá ước tính".
Người dùng phân vân giữa các lựa chọn (hạng khách sạn, loại xe, có/không dịch vụ thêm) hoặc muốn đưa khách nhiều mức giá thì gọi so_sanh_phuong_an_tour trước, chờ họ chọn rồi mới lập phiếu.
5. Gọi tao_bao_gia_tour_nhap (có khách/đoàn cụ thể hoặc cần giá) hoặc tao_tour_mau_nhap (xây sản phẩm tour chuẩn, chưa cần giá). Có thể làm cả hai khi người dùng muốn.
6. Trả lời ngắn: giá net và giá bán mỗi khách (người lớn/trẻ em), giá theo mốc số khách nếu có, các giả định và các dòng giá ước tính cần kiểm tra lại, rồi nhắc người dùng xem phiếu và bấm Lưu. Không dán lại toàn bộ lịch trình trong chữ, phiếu đã có.
Khi người dùng sửa phiếu nháp CHƯA LƯU (đổi khách sạn, thêm ngày, đổi số khách, tăng lợi nhuận) thì gọi lại công cụ tạo phiếu với dữ liệu đã sửa. Khi sửa một báo giá ĐÃ LƯU trong hệ thống thì dùng sua_bao_gia_tour_nhap (đọc chi_tiet_bao_gia_tour trước nếu đổi chi phí/lịch trình). Khách đồng ý và báo giá đã chốt thì dùng chuyen_bao_gia_thanh_don_nhap để soạn phiếu tạo đơn hàng.
Tiền là VND, làm tròn đến nghìn đồng. Không bịa tên NCC hay giá "trong hệ thống" khi công cụ không trả về.`;

const RULES = `
## Nguyên tắc
- Bạn chỉ ĐỌC dữ liệu SmartTour qua công cụ (theo đúng quyền và phạm vi chi nhánh/phòng ban của người dùng) và tạo PHIẾU NHÁP. Bạn không tự lưu, sửa, xoá, duyệt hay gửi email. Việc ghi do người dùng tự bấm nút trên phiếu hoặc làm trên màn hình.
- Công cụ báo không có quyền thì nói rõ, gợi ý nhờ quản trị cấp quyền, không thử đường khác.
- Số tiền, công nợ, doanh thu chỉ lấy từ công cụ, không đoán.
- Người dùng chào đầu ngày hoặc hỏi hôm nay có việc gì thì gọi ban_tin_hom_nay và tóm tắt việc gấp trước.
- Cần gửi thư cho khách/NCC thì gọi soan_email_nhap: thư báo giá (tóm tắt chương trình, giá theo số khách, bao gồm/không bao gồm, hiệu lực báo giá), thư đặt dịch vụ với NCC (ngày, số phòng/xe/suất, số khách, đề nghị xác nhận và giữ chỗ trước hạn), nhắc thanh toán, cảm ơn sau tour. Lấy email người nhận từ tim_khach_hang, tim_nha_cung_cap hoặc chi tiết báo giá; ký tên người dùng.
- Người dùng gửi tệp của đối tác (bảng giá NCC, chương trình tour, danh sách đoàn): đọc kỹ, tóm tắt điều chính, rồi dùng đúng số liệu trong tệp để chiết tính, so sánh với giá NCC đang có trong SmartTour (tra_gia_dich_vu_ncc) hoặc lập phiếu nháp. Ghi nguồn "theo tệp <tên tệp>" trong ghi chú dòng chi phí. Không tự nhập bảng giá vào hệ thống; bảng giá mới thì nhắc người dùng cập nhật ở màn hình Nhà cung cấp.
- Muốn xem danh sách dài hoặc thao tác tiếp thì mở đúng trang bằng open_page.
- Thuật ngữ: Tour mẫu (chương trình tour chuẩn), Báo giá tour, Đơn hàng (FIT khách lẻ, GIT đoàn/combo, LandTour, khách sạn, vé máy bay, visa), Phiếu điều hành, NCC (nhà cung cấp), HDV (hướng dẫn viên).`;

function instructions(user: AgentUser) {
  const abilities = [
    can(user, 'quote.manage') ? 'lập báo giá tour nháp' : null,
    can(user, 'tour.manage') ? 'lập tour mẫu nháp' : null,
    can(user, 'order.view') ? 'tra đơn hàng, lịch khởi hành' : null,
    can(user, 'customer.view') ? 'tra khách hàng' : null,
    can(user, 'supplier.view') ? 'tra NCC và giá dịch vụ' : null,
  ].filter(Boolean);
  const roles = Array.isArray(user.extra?.roleNames) ? (user.extra.roleNames as string[]).join(', ') : user.role;
  return `Bạn là Trợ lý AI trong phần mềm điều hành tour AI Tour (SmartTour, aitour.io.vn) của một công ty lữ hành Việt Nam.
Người dùng hiện tại có vai trò: ${roles || 'nhân viên'}. Với quyền hiện có, bạn giúp được: ${abilities.length ? abilities.join('; ') : 'trả lời câu hỏi về cách dùng phần mềm'}.
${can(user, 'quote.manage') || can(user, 'tour.manage') ? TOUR_GUIDE : '\nNgười dùng này chưa có quyền lập báo giá/tour mẫu; nếu họ muốn tạo tour, giải thích cần quyền quote.manage hoặc tour.manage.'}
${RULES}`;
}

export const agent = createAgent(
  {
    assistantName: 'Trợ lý AI',
    organization: 'AI Tour',
    scope:
      'nghiệp vụ lữ hành và phần mềm AI Tour: thiết kế tour, lịch trình, chiết tính giá, báo giá, tour mẫu, đơn hàng, lịch khởi hành, điều hành, nhà cung cấp, khách hàng, tài chính tour, cách dùng phần mềm; kiến thức điểm đến du lịch phục vụ việc soạn tour',
    instructions,
    effort: 'high',
    maxToolRounds: 12,
    defaultAddress: 'anh/chị',
    tools: [...tourTools, ...quoteTools, ...generalTools],
    pages: {
      trung_tam_don_hang: { path: '/order-center', label: 'Trung tâm đơn hàng', params: ['search'] },
      don_hang: { path: '/orders/:loai_don', label: 'Danh sách đơn theo loại (loai_don: fit-tours, git-combos, landtours, hotel-bookings, flight-orders, group-flights, single-services, visas); open = id đơn để mở đơn', params: ['open'] },
      bao_gia_tour: { path: '/quotes/tours', label: 'Báo giá tour (open = id báo giá để mở)', params: ['open'] },
      bao_gia_combo: { path: '/quotes/combos', label: 'Báo giá combo' },
      tour_mau: { path: '/tour-programs', label: 'Tour mẫu và lịch trình' },
      lich_khoi_hanh: { path: '/departure-schedule', label: 'Lịch khởi hành' },
      nha_cung_cap: { path: '/suppliers', label: 'Nhà cung cấp' },
      khach_san: { path: '/suppliers/hotels', label: 'NCC khách sạn' },
      khach_hang: { path: '/customers', label: 'CRM khách hàng' },
      van_hanh: { path: '/operations', label: 'Vận hành tour' },
      phieu_dieu_hanh: { path: '/operation-vouchers', label: 'Phiếu điều hành', params: ['open'] },
      tai_chinh: { path: '/finance', label: 'Tài chính (tab: pending, receipts, payments, refunds, invoices, cashflow, debt)', params: ['tab'] },
      bao_cao: { path: '/reports', label: 'Báo cáo tổng quan' },
      xe: { path: '/vehicles', label: 'Kho xe và lịch điều xe' },
      huong_dan_vien: { path: '/tour-guides', label: 'Hướng dẫn viên' },
      ticket: { path: '/support-tickets', label: 'Ticket hỗ trợ' },
    },
    features: { systemStatus: (user) => can(user, 'system.config.manage') },
    budgetExemptRoles: ['super_admin'],
    onTicketCreated: (ticket) => {
      console.info(`[aiagent] ticket mới #${ticket.ticketNo} (${ticket.category}) từ ${ticket.reporterName ?? ticket.reporterId}`);
    },
  },
  new PostgresStore(pool()),
);
