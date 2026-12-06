// Display names for supplier categories created in English (seed data); the stored name is not changed.
const supplierCategoryLabels: Record<string, string> = {
  'attraction ticket': 'Vé tham quan',
  'attraction tickets': 'Vé tham quan',
  bus: 'Nhà xe tuyến cố định',
  flight: 'Vé máy bay',
  'flight ticket': 'Vé máy bay',
  'flight tickets': 'Vé máy bay',
  guide: 'Hướng dẫn viên',
  guides: 'Hướng dẫn viên',
  'tour guide': 'Hướng dẫn viên',
  hotel: 'Khách sạn',
  'demo hotel': 'Khách sạn demo',
  landtour: 'LandTour',
  'land tour': 'LandTour',
  other: 'Chi phí khác',
  'other cost': 'Chi phí khác',
  passport: 'Visa / hộ chiếu',
  'passport visa': 'Visa / hộ chiếu',
  restaurant: 'Nhà hàng',
  restaurants: 'Nhà hàng',
  'series ticket': 'Vé series',
  transport: 'Vận chuyển',
  vehicle: 'Vận chuyển',
  villa: 'Biệt thự',
  villas: 'Biệt thự',
  voucher: 'Voucher',
  vouchers: 'Voucher',
  water: 'Nước suối',
};

export function supplierCategoryLabel(value?: string | null) {
  const raw = String(value || '').trim();
  if (!raw) return 'Chưa phân loại';
  const key = raw.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return supplierCategoryLabels[key] || raw;
}
