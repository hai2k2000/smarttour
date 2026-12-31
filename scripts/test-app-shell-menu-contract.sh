#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-/opt/smarttour}"
cd "$REPO_DIR"

node <<'NODE'
const fs = require('fs');

const source = fs.readFileSync('apps/web/app/AppShell.tsx', 'utf8');
const css = fs.readFileSync('apps/web/app/globals.css', 'utf8');
const failures = [];

const expectedGroupOrder = [
  'Workspace',
  'Khách hàng',
  'Báo giá & Tour mẫu',
  'Đơn hàng',
  'Điều hành Tour',
  'Nhà cung cấp',
  'Tài chính/Kế toán',
  'Báo cáo & KPI',
  'Hệ thống',
];

const groupsBlock = source.slice(source.indexOf('const groups: '), source.indexOf('const shortcuts'));
let previousIndex = -1;
for (const title of expectedGroupOrder) {
  const token = `title: '${title}'`;
  const index = groupsBlock.indexOf(token);
  if (index < 0) failures.push(`missing menu group: ${title}`);
  if (index >= 0 && index <= previousIndex) failures.push(`menu group out of order: ${title}`);
  if (index >= 0) previousIndex = index;
}

const supplierGroupStart = groupsBlock.indexOf("key: 'suppliers'");
const supplierGroupEnd = groupsBlock.indexOf("key: 'finance'", supplierGroupStart);
const supplierGroupBlock = groupsBlock.slice(supplierGroupStart, supplierGroupEnd);
const expectedSupplierItems = [
  ["Tất cả nhà cung cấp", "/suppliers"],
  ["Khách sạn", "/suppliers/hotels"],
  ["Vouchers", "/suppliers/vouchers"],
  ["Vé tham quan", "/suppliers/attraction-tickets"],
  ["Nhà hàng", "/suppliers/restaurants"],
  ["Vé máy bay", "/suppliers/flights"],
  ["LandTour", "/suppliers/landtour-suppliers"],
  ["Nước suối", "/suppliers/water"],
  ["Vận chuyển", "/suppliers/transport"],
  ["Nhà xe", "/suppliers/bus"],
  ["Chi phí khác", "/suppliers/other"],
  ["Villas", "/suppliers/villas"],
  ["Hộ chiếu", "/suppliers/passport"],
  ["Tour Guide", "/suppliers/guides"],
  ["Series vé", "/suppliers/series-tickets"],
];
previousIndex = -1;
for (const [label, href] of expectedSupplierItems) {
  const token = `{ label: '${label}', href: '${href}'`;
  const index = supplierGroupBlock.indexOf(token);
  if (index < 0) failures.push(`missing supplier menu item: ${label} -> ${href}`);
  if (index >= 0 && index <= previousIndex) failures.push(`supplier menu item out of order: ${label}`);
  if (index >= 0) previousIndex = index;
}

// Menu gọn: mỗi trang chỉ xuất hiện một lần, và trang gom lại vẫn còn đường vào.
const hrefs = [...groupsBlock.matchAll(/href: '([^']+)'/g)].map((match) => match[1]);
for (const href of new Set(hrefs)) if (hrefs.filter((item) => item === href).length > 1) failures.push(`duplicate menu link: ${href}`);
for (const href of ['/tour-guides/report', '/fit-tours', '/git-tours', '/landtours', '/finance?tab=debt', '/finance?tab=cashflow', '/customers?view=campaigns', '/tour-programs', '/vehicles', '/commission-reports', '/profile']) {
  if (!hrefs.includes(href)) failures.push(`menu link lost: ${href}`);
}
if (!source.includes('if (item.minor && !active) return null;')) failures.push('minor items must stay out of the sidebar unless active');

for (const token of [
  'openNavGroups',
  'toggleNavGroup',
  'smarttour.sidebar.navGroups',
  'navGroupHeader',
  'aria-expanded={groupOpen}',
  'aria-controls={`nav-group-${group.key}`}',
  'navGroupItems',
  'navGroupToggleIcon',
]) {
  if (!source.includes(token)) failures.push(`AppShell missing collapsible menu token: ${token}`);
}

for (const token of [
  '.navGroupHeader',
  '.navGroupHeader:hover',
  '.navGroupToggleIcon',
  '.navGroup.collapsed .navGroupItems',
  '.sidebarCollapsed .navGroupHeader span',
]) {
  if (!css.includes(token)) failures.push(`globals.css missing submenu style: ${token}`);
}

if (failures.length) {
  console.error('FAIL_APP_SHELL_MENU_CONTRACT');
  failures.forEach((failure) => console.error(failure));
  process.exit(1);
}

console.log('TEST_APP_SHELL_MENU_CONTRACT_OK');
NODE
