// Contract for quote pax ranges (TourKit: báo giá theo khoảng số khách, chốt số khách khi tạo đơn).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

expect(/model TourQuote \{[\s\S]*?paxTiers\s+Int\[\]\s+@default\(\[\]\)/.test(read('prisma/schema.prisma')), 'TourQuote must store pax tiers');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261209150000_quote_pax_tiers/migration.sql')), 'quote pax tiers migration must exist');

const api = read('apps/api/src/modules/quotes/quote-pax-tiers.ts');
expect(api.includes('const netPrice = input.commonCostTotal / totalPax + input.privateCostTotal;'), 'tier price must share common costs across the group');
expect(api.includes('[...tiers].sort((a, b) => a - b)'), 'tiers must be unique and ascending');

const dto = read('apps/api/src/modules/quotes/dto/quote-tour.dto.ts');
expect(/paxTiers\?: number\[\];/.test(dto), 'quote DTO must accept paxTiers');
expect(/class ConvertTourQuoteDto \{[\s\S]*?adultQty\?: number;[\s\S]*?childQty\?: number;[\s\S]*?infantQty\?: number;/.test(dto), 'convert DTO must accept final guest counts');

const service = read('apps/api/src/modules/quotes/quotes.service.ts');
expect(service.includes('tourQuoteToOrderDto(this.withFinalPax(full, dto))'), 'conversion must price the order at the final pax');
expect(service.includes("paxTiers: normalizePaxTiers(dto.paxTiers)"), 'saved tiers must be normalized');
expect(/private withFinalPax[\s\S]*?this\.calculateTourQuote\(/.test(service), 'final pax must reuse the quote formula');

const web = read('apps/web/app/quotes/tours/QuoteToursClient.tsx');
expect(web.includes("register('paxTiersText')"), 'quote form must take the pax tiers');
expect(web.includes('Giá theo số khách'), 'quote form must show a price per group size');
expect(web.includes('adultQty: finalPax.adult, childQty: finalPax.child, infantQty: finalPax.infant'), 'create order must send the final pax');

if (failures.length) {
  console.error('Quote pax tiers contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Quote pax tiers contract passed.');
