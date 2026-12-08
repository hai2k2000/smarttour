export const orderRouteTypes = ['fit-tours', 'git-combos', 'landtours', 'hotel-bookings', 'flight-orders', 'group-flights', 'single-services', 'visas'] as const;

export type OrderRouteType = (typeof orderRouteTypes)[number];

export const orderRouteByType: Record<string, OrderRouteType> = {
  FIT_TOUR: 'fit-tours',
  GIT_COMBO: 'git-combos',
  LANDTOUR: 'landtours',
  HOTEL_BOOKING: 'hotel-bookings',
  FLIGHT_ORDER: 'flight-orders',
  GROUP_FLIGHT: 'group-flights',
  SINGLE_SERVICE: 'single-services',
  VISA_ORDER: 'visas',
};

export type OrderConfig = {
  pageTitle: string;
  title: string;
  shortTitle: string;
  workflowLabel: string;
  steps: string[];
  nameLabel: string;
  codeLabel: string;
};

export const orderConfigs: Record<OrderRouteType, OrderConfig> = {
  'fit-tours': { pageTitle: 'Đơn tour FIT', title: 'Tạo tour khách lẻ FIT', shortTitle: 'Đơn tour FIT', workflowLabel: 'FIT', nameLabel: 'Tên tour', codeLabel: 'Mã tour', steps: ['Tính giá', 'Thông tin tour', 'Dự toán dịch vụ', 'Điều hành dịch vụ', 'Phiếu bàn giao', 'Phiếu đánh giá dịch vụ'] },
  'git-combos': { pageTitle: 'Đơn GIT / Combo', title: 'Tạo tour GIT / Combo', shortTitle: 'Đơn GIT / Combo', workflowLabel: 'GIT / Combo', nameLabel: 'Lịch trình', codeLabel: 'Mã tour', steps: ['Tính giá', 'Thông tin tour', 'Dự toán dịch vụ', 'Điều hành dịch vụ', 'Danh sách thành viên', 'Phiếu bàn giao', 'Phiếu đánh giá dịch vụ'] },
  landtours: { pageTitle: 'Đơn LandTour', title: 'Tạo đơn LandTour', shortTitle: 'Đơn LandTour', workflowLabel: 'LandTour', nameLabel: 'Lịch trình', codeLabel: 'Mã tour', steps: ['Tính giá', 'Thông tin tour', 'Dự toán dịch vụ', 'Điều hành dịch vụ', 'Phiếu bàn giao', 'Phiếu đánh giá dịch vụ'] },
  'hotel-bookings': { pageTitle: 'Booking phòng khách sạn', title: 'Tạo booking phòng khách sạn', shortTitle: 'Booking phòng khách sạn', workflowLabel: 'Phòng khách sạn', nameLabel: 'Tên tour / dịch vụ', codeLabel: 'Mã booking', steps: ['Thông tin booking', 'Dịch vụ và giá', 'Danh sách thành viên', 'Điều khoản', 'Đánh giá dịch vụ'] },
  'flight-orders': { pageTitle: 'Vé máy bay lẻ', title: 'Tạo đơn vé máy bay lẻ', shortTitle: 'Vé máy bay lẻ', workflowLabel: 'Vé máy bay', nameLabel: 'Tên booking / PNR', codeLabel: 'Mã vé', steps: ['Thông tin vé', 'Chặng bay', 'Hành khách', 'Điều khoản', 'Đánh giá'] },
  'group-flights': { pageTitle: 'Vé máy bay đoàn', title: 'Tạo đơn vé máy bay đoàn', shortTitle: 'Vé máy bay đoàn', workflowLabel: 'Vé đoàn', nameLabel: 'Tên đoàn / PNR', codeLabel: 'Mã vé đoàn', steps: ['Thông tin vé đoàn', 'Chặng bay', 'Hành khách', 'Điều khoản', 'Đánh giá'] },
  visas: { pageTitle: 'Đơn Visa', title: 'Tạo đơn Visa', shortTitle: 'Đơn Visa', workflowLabel: 'Visa', nameLabel: 'Tên đơn / hồ sơ', codeLabel: 'Mã hồ sơ', steps: ['Thông tin hồ sơ', 'Dịch vụ và giá', 'Danh sách thành viên', 'Điều khoản', 'Đánh giá'] },
  'single-services': { pageTitle: 'Đơn dịch vụ lẻ', title: 'Tạo đơn dịch vụ lẻ', shortTitle: 'Đơn dịch vụ lẻ', workflowLabel: 'Dịch vụ lẻ', nameLabel: 'Tên dịch vụ', codeLabel: 'Mã đơn', steps: ['Thông tin dịch vụ', 'Dịch vụ và giá', 'Danh sách thành viên', 'Điều khoản', 'Đánh giá'] },
};

export const orderNavigation = orderRouteTypes.map((type) => ({
  type,
  href: `/orders/${type}`,
  label: orderConfigs[type].pageTitle,
  workflowLabel: orderConfigs[type].workflowLabel,
}));

export function isOrderRouteType(value: string): value is OrderRouteType {
  return orderRouteTypes.includes(value as OrderRouteType);
}
