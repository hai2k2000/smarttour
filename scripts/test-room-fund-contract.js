const fs = require('fs');
const read = (file) => fs.readFileSync(file, 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const page = read('apps/web/app/room-fund/page.tsx');
const client = read('apps/web/app/room-fund/RoomFundClient.tsx');
const shell = read('apps/web/app/AppShell.tsx');
const controller = read('apps/api/src/modules/suppliers/suppliers.controller.ts');

assert(controller.includes("@Get('hotel-allotments/inventory')"), 'reuses the existing inventory endpoint');
assert(page.includes('<h1>Quỹ phòng</h1>') && page.includes("'supplier.view'"), 'page title and permission');
assert(client.includes('/api/suppliers/hotel-allotments/inventory?') && client.includes('startDate') && client.includes('endDate'), 'client loads inventory by date range');
assert(client.includes("row.dayType === 'WEEKDAY'") && client.includes("row.dayType === 'WEEKEND'"), 'day type decides which days a row applies to');
for (const label of ['Tìm khách sạn', 'Tỉnh thành', 'Còn lại', 'Đang khóa', 'Hôm nay', 'Không có quỹ phòng trong khoảng ngày này.']) {
  assert(client.includes(label), 'client missing label: ' + label);
}
assert(!/method:\s*'(POST|PUT|PATCH|DELETE)'/.test(client), 'room fund grid is read-only');
assert(shell.includes("{ label: 'Quỹ phòng', href: '/room-fund'"), 'menu entry');
for (const [name, text] of [['page', page], ['client', client]]) {
  assert(!text.includes(String.raw`\u`), name + ' contains a unicode escape');
  assert(!/[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]/.test(text.replace(/\?\.|\? |\?[a-zA-Z]+=/g, '')), name + ' contains corrupted Vietnamese');
}

console.log('room fund contract: PASS');
