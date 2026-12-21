// Trợ lý AI (web): giữ các ràng buộc an toàn và cách triển khai.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const read = (file) => fs.readFileSync(file, 'utf8');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

// 1. Công cụ máy chủ của trợ lý chỉ ĐỌC API (GET); ghi chỉ qua thẻ nháp người dùng bấm.
for (const file of fs.readdirSync('apps/web/ai')) {
  const source = read(path.join('apps/web/ai', file));
  check(!/method:\s*['"](POST|PUT|PATCH|DELETE)['"]/i.test(source), `apps/web/ai/${file}: công cụ trợ lý không được gọi API ghi`);
}
// Mỗi thẻ nháp công cụ đẩy ra phải có giao diện; thẻ ghi gọi đúng API mà màn hình Báo giá tour dùng.
const dock = read('apps/web/app/ai-assistant/AssistantDock.tsx');
const cardsUi = read('apps/web/app/ai-assistant/TourDraftCards.tsx');
for (const file of fs.readdirSync('apps/web/ai')) {
  for (const match of read(path.join('apps/web/ai', file)).matchAll(/type:\s*'([a-z_]+)',\s*data:/g)) {
    check(dock.includes(`${match[1]}:`), `thẻ ${match[1]} (apps/web/ai/${file}) chưa đăng ký trong AssistantDock cardRenderers`);
  }
}
check(cardsUi.includes("sendJson('PUT', `/quotes/tours/${encodeURIComponent(id)}`"), 'thẻ sửa báo giá phải PUT /quotes/tours/:id');
check(cardsUi.includes('/quotes/tours/${encodeURIComponent(id)}/convert'), 'thẻ tạo đơn phải gọi POST /quotes/tours/:id/convert');
const quoteTools = read('apps/web/ai/quote-tools.ts');
check(quoteTools.includes("can(user, 'quote.manage') && can(user, 'order.manage')"), 'tạo đơn từ báo giá cần quote.manage + order.manage như API');
const api = read('apps/web/ai/smarttour-api.ts');
check(api.includes("'Cookie'") || api.includes('Cookie:'), 'smarttour-api.ts phải gọi API bằng phiên của chính người dùng');

// 2. Công thức giá trên thẻ nháp phải khớp QuotesService.calculateTourQuote.
const service = read('apps/api/src/modules/quotes/quotes.service.ts');
const math = read('apps/web/ai/tour-quote-math.ts');
const formula = '(item.quantity ?? 1) * (item.serviceCount ?? 1) * (item.unitPrice ?? 0) * (item.exchangeRate ?? 1) + (item.vat ?? 0)';
check(service.includes(formula) && math.includes(formula), 'công thức thành tiền dòng chi phí lệch giữa API và tour-quote-math.ts');
check(service.includes('commonCostTotal / totalPax + privateCostTotal') && math.includes('commonCostTotal / Math.max(1, totalPax) + privateCostTotal'), 'công thức giá net lệch giữa API và tour-quote-math.ts');

// 3. Bảng của trợ lý nằm trong schema "aiagent", không đụng bảng nghiệp vụ.
const migration = read('prisma/migrations/20261218150000_ai_assistant/migration.sql');
for (const match of migration.matchAll(/(?:table if not exists|alter table|insert into|\bon(?! conflict))\s+([a-z_."]+)/gi)) {
  check(match[1].startsWith('aiagent.'), `migration trợ lý chạm bảng ngoài schema aiagent: ${match[1]}`);
}
check(read('apps/web/ai/agent.ts').includes('search_path=aiagent'), 'agent.ts phải nối DB với search_path=aiagent');

// 4. Triển khai: nginx chuyển /api/aiagent/ sang web; Docker có gói bộ khung.
const nginx = read('deploy/nginx/default.conf');
const aiBlock = nginx.indexOf('location ^~ /api/aiagent/');
check(aiBlock > 0 && nginx.slice(aiBlock, aiBlock + 400).includes('proxy_pass http://smarttour-web:3000;'), 'nginx thiếu location /api/aiagent/ trỏ về web');
const pkg = JSON.parse(read('apps/web/package.json'));
const dep = pkg.dependencies['@hai2k2000/aiagent'] || '';
check(dep.startsWith('file:../../vendor/') && fs.existsSync(path.join('apps/web', dep.slice(5))), 'gói @hai2k2000/aiagent phải trỏ tới tệp có thật trong vendor/');
for (const dockerfile of ['apps/web/Dockerfile', 'apps/api/Dockerfile']) {
  const source = read(dockerfile);
  check(source.indexOf('COPY vendor ./vendor') > -1 && source.indexOf('COPY vendor ./vendor') < source.indexOf('RUN npm ci'), `${dockerfile} phải COPY vendor trước npm ci`);
}

if (failures.length) {
  console.error(`AI assistant contract failed:\n${failures.join('\n')}`);
  process.exit(1);
}
assert.ok(true);
console.log('AI_ASSISTANT_CONTRACT_OK');
