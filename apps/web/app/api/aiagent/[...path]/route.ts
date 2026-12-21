import { createAgentHandler } from '@hai2k2000/aiagent/next';
import type { AgentUser } from '@hai2k2000/aiagent';
import { agent } from '../../../../ai/agent';
import { can, fetchCurrentUser, readAuthToken, type SmartTourUser } from '../../../../ai/smarttour-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function addressFor(user: SmartTourUser) {
  const gender = (user.gender ?? '').trim().toLowerCase();
  const prefix = ['male', 'nam', 'm'].includes(gender) ? 'anh' : ['female', 'nu', 'nữ', 'f'].includes(gender) ? 'chị' : 'anh/chị';
  const givenName = (user.name ?? '').trim().split(/\s+/).pop();
  return givenName ? `${prefix} ${givenName}` : prefix;
}

async function getUser(request: Request): Promise<AgentUser | null> {
  const token = readAuthToken(request);
  if (!token) return null;
  const user = await fetchCurrentUser(token);
  if (!user?.id) return null;
  const permissions = Array.isArray(user.permissions) ? user.permissions : [];
  const roles = Array.isArray(user.roles) ? user.roles : [];
  return {
    id: user.id,
    name: user.name || user.username || 'Người dùng',
    role: roles[0]?.code ?? 'staff',
    address: addressFor(user),
    // token chỉ dùng ở máy chủ để công cụ gọi API SmartTour bằng phiên của chính người này; không gửi cho mô hình.
    extra: { token, permissions, roleNames: roles.map((role) => role.name), branch: user.branch, department: user.department, dataScope: user.dataScope },
  };
}

const isAdmin = (user: AgentUser) => can(user, 'system.config.manage');

export const { GET, POST, PUT, PATCH, DELETE } = createAgentHandler({
  agent,
  getUser,
  isAdmin,
  suggestions: (user) => [
    'Bản tin hôm nay của tôi',
    ...(can(user, 'quote.manage') ? ['Lên báo giá tour Hà Nội – Hạ Long – Ninh Bình 3N2Đ cho đoàn 25 khách', 'So sánh tour Đà Nẵng – Hội An 4N3Đ khách sạn 3 sao và 4 sao'] : []),
    ...(can(user, 'tour.manage') ? ['Xây tour mẫu Sapa – Fansipan 3 ngày 2 đêm'] : []),
    ...(can(user, 'order.view') ? ['Tuần này có những đoàn nào khởi hành?', 'Đơn nào khách còn nợ?'] : []),
    'Có thông báo gì cần tôi xử lý?',
  ].slice(0, 5),
  onBudgetExceeded: ({ monthCost, budget }) => {
    console.warn(`[aiagent] chi phí AI tháng ${monthCost.toFixed(2)} USD đã vượt ngân sách ${budget} USD`);
  },
});
