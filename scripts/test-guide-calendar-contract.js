import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (file) => fs.readFileSync(file, 'utf8');
const controller = read('apps/api/src/modules/tour-guides/tour-guides.controller.ts');
if (controller.indexOf("@Get('schedules')") > controller.indexOf("@Get(':id')")) throw new Error('route order');
const dto = read('apps/api/src/modules/tour-guides/dto/guide-schedule-calendar.dto.ts');
for (const token of ['IsDateString', 'IsIn', 'MaxLength', 'from', 'to', 'status', 'search', 'marketGroup']) if (!dto.includes(token)) throw new Error(`missing ${token}`);
const service = read('apps/api/src/modules/tour-guides/tour-guides.service.ts');
for (const token of ['guideScopeWhere', 'guideScheduleScopeWhere', 'take: 200', '62 * 86400000']) if (!service.includes(token)) throw new Error(`missing ${token}`);
import ts from 'typescript';
const source = read('apps/api/src/modules/tour-guides/guide-schedule-conflicts.ts');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', output)(require, module, module.exports);
const { findScheduleConflicts } = module.exports;
const d = (value) => new Date(`2026-12-${value}T00:00:00Z`);
if (findScheduleConflicts([{ id: 'a', startDate: d('01'), endDate: d('03'), status: 'BUSY' }, { id: 'b', startDate: d('02'), endDate: d('04'), status: 'CONFIRMED' }]).length !== 1) throw new Error('overlap');
if (findScheduleConflicts([{ id: 'a', startDate: d('01'), endDate: d('03'), status: 'BUSY' }, { id: 'b', startDate: d('03'), endDate: d('04'), status: 'BUSY' }]).length !== 0) throw new Error('touching');
if (findScheduleConflicts([{ id: 'a', startDate: d('01'), endDate: d('03'), status: 'BUSY' }, { id: 'b', startDate: d('02'), endDate: d('04'), status: 'CANCELLED' }]).length !== 0) throw new Error('cancelled');
if (!service.includes("'Khoảng ngày tối đa 62 ngày'")) throw new Error('range message must be Vietnamese with accents');
if (!service.includes('AND: [this.guideScheduleScopeWhere(user), marketWhere]')) throw new Error('market filter must not replace the data-scope OR');

const page = read('apps/web/app/tour-guide-calendar/page.tsx');
const client = read('apps/web/app/tour-guide-calendar/TourGuideCalendarClient.tsx');
const shell = read('apps/web/app/AppShell.tsx');
if (!page.includes('Lịch điều hướng dẫn viên') || !page.includes("'guide.view'")) throw new Error('page title and permission');
for (const label of ['Trùng lịch', 'Tìm hướng dẫn viên', 'Thị trường', 'Hôm nay', 'Không có hướng dẫn viên phù hợp.']) if (!client.includes(label)) throw new Error('client missing label: ' + label);
if (!client.includes('/api/tour-guides/schedules')) throw new Error('client endpoint');
if (!shell.includes("href: '/tour-guide-calendar'")) throw new Error('menu entry');
for (const [name, text] of [['page', page], ['client', client]]) {
  if (text.includes(String.raw`\u`)) throw new Error(name + ' contains a unicode escape');
  if (/[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]/.test(text.replace(/\?\.|\? |\?[a-zA-Z]+=/g, ''))) throw new Error(name + ' contains corrupted Vietnamese');
}
console.log('guide calendar contract passed');


