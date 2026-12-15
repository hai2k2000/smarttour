#!/usr/bin/env node
// Bàn làm việc: dữ liệu thật thay chữ cố định, và mọi nguồn mới đều có kiểm quyền.
const fs = require('fs');
const path = require('path');

const root = process.env.REPO_DIR || path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const controller = read('apps/api/src/modules/operations/operations.controller.ts');
const service = read('apps/api/src/modules/operations/operations.service.ts');
const data = read('apps/web/app/workspace/workspace-data.ts');
const page = read('apps/web/app/workspace/page.tsx');

assert(/@Get\('my-tasks'\)\s*\n\s*@RequirePermissions\('operation\.form\.view'\)/.test(controller), 'my-tasks must require operation.form.view.');
assert(/listMyTasks[\s\S]{0,600}formScopeWhere\(\{\}, user\)/.test(service), 'my-tasks must apply the operation form data scope.');
assert(data.includes("canViewOperations ? apiGet<OperationTaskRow[]>('/api/operations/my-tasks'"), 'Workspace must not fetch my-tasks without operation.form.view.');
assert(data.includes('canViewCustomers && careOwner ? apiGet<CareTaskRow[]>'), 'Workspace must not fetch care tasks without customer.view.');
assert(data.includes("apiGet<WorkspaceNotifications>('/api/notifications'"), 'Workspace notifications must come from the notifications API.');
assert(!page.includes('function notificationRows('), 'Workspace must not build fake notifications from orders.');
assert(!page.includes("'Xử lý công việc quá hạn'"), 'Workspace must not show placeholder task rows.');
assert(page.includes('<MarkAllReadButton'), 'Mark-all-read must call the API, not link elsewhere.');
assert(page.includes('href="/departure-schedule">Xem tháng'), 'Calendar month link must open the departure schedule.');

console.log('workspace desk contract ok');
