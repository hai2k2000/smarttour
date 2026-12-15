import { BriefcaseBusiness, CalendarDays, CheckCircle2, ClipboardList, Clock, Plus, UserCircle } from 'lucide-react';
import Link from 'next/link';
import { getWorkspaceData, WorkspaceNotification, WorkspaceOrder, WorkspacePayment, WorkspaceReceipt, WorkspaceTask } from './workspace-data';
import { MarkAllReadButton, WorkspaceTabs } from './WorkspaceClient';

export const dynamic = 'force-dynamic';

const weekDays = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

export default async function WorkspacePage() {
  const data = await getWorkspaceData();
  const user = data.user;
  const today = new Date();
  const calendar = calendarDays(today, data.orders);
  const notifications = data.notifications.items;
  const topDebts = (data.finance.customerDebtRows || []).slice(0, 8);
  const pendingReceipts = data.receipts.filter((row) => isPendingApproval(row.approvalStatus)).slice(0, 5);
  const pendingPayments = data.payments.filter((row) => isPendingApproval(row.approvalStatus)).slice(0, 5);
  const tasks = data.tasks;
  const taskGroups = groupTasks(tasks, today);
  const appointments = tasks.filter((task) => task.source === 'care' && dateKey(task.dueDate ? new Date(task.dueDate) : null) === dateKey(today));
  const company = data.company;

  return (
    <section className="workspace workspaceDeskPage">
      <header className="workspaceDeskHero panel">
        <div className="workspaceProfile">
          <div className="workspaceAvatar"><UserCircle size={58} /></div>
          <div>
            <p className="eyebrow">Hồ sơ chuyên viên</p>
            <h1>{user?.name || 'Admin SmartTour'}</h1>
            <span className="statusPill statusPillNeutral">{user?.roles?.[0]?.name || 'Người dùng hệ thống'}</span>
          </div>
        </div>
        <div className="workspaceWorkInfo">
          <InfoLine label="Ngày vào làm việc" value={user?.joinedAt ? shortDate(user.joinedAt) : 'Chưa cập nhật'} muted={!user?.joinedAt} />
          <InfoLine label="Số ngày làm việc" value={user?.joinedAt ? `${daysSince(user.joinedAt, today).toLocaleString('vi-VN')} ngày` : '-'} />
          <InfoLine label="Thâm niên" value={user?.joinedAt ? seniority(user.joinedAt, today) : '-'} />
        </div>
        <div className="workspaceWorkRatio">
          <h2>Tỉ lệ công việc</h2>
          <div className="workspaceLegend">
            <span><i style={{ background: '#98a2b3' }} /> Chưa bắt đầu ({countStatus(tasks, ['PENDING'])})</span>
            <span><i style={{ background: '#5b8def' }} /> Đang thực hiện ({countStatus(tasks, ['IN_PROGRESS'])})</span>
            <span><i style={{ background: '#9e77ed' }} /> Đang kiểm tra ({countStatus(tasks, ['PROBLEM'])})</span>
            <span><i style={{ background: 'var(--dn-success)' }} /> Hoàn thành ({countStatus(tasks, ['DONE'])})</span>
            <span><i style={{ background: 'var(--dn-danger)' }} /> Hủy ({countStatus(tasks, ['CANCELLED'])})</span>
          </div>
        </div>
      </header>

      <nav className="workspaceQuickActions panel" aria-label="Thao tác nhanh">
        <Link href="/attendance"><Clock size={18} /> Chấm công</Link>
        <Link href="/operations"><Plus size={18} /> Tạo việc</Link>
        <Link href="/sales-pipeline"><BriefcaseBusiness size={18} /> Tạo cơ hội</Link>
        <Link href="/customer-care"><CalendarDays size={18} /> Tạo lịch hẹn</Link>
        <Link href="/customers"><UserCircle size={18} /> Tạo dữ liệu khách</Link>
        <Link href="/order-center"><ClipboardList size={18} /> Tạo đơn</Link>
      </nav>

      {data.errors.length ? <div className="workspaceNotice panel">Một số dữ liệu chưa tải được: {data.errors.slice(0, 3).join('; ')}</div> : null}

      <div className="workspaceDeskGrid">
        <aside className="workspaceSideStack">
          <section className="workspaceCard panel">
            <p className="eyebrow">Hồ sơ</p>
            <h2>Thông tin cá nhân</h2>
            <dl className="workspaceInfoList">
              <div><dt>ID</dt><dd>{user?.username || '-'}</dd></div>
              <div><dt>Email</dt><dd>{user?.email || '-'}</dd></div>
              <div><dt>Điện thoại</dt><dd>{user?.phone || '-'}</dd></div>
              <div><dt>Văn phòng</dt><dd>{user?.branch || 'Chi nhánh Tổng'}</dd></div>
            </dl>
          </section>

          <section className="workspaceCard panel">
            <p className="eyebrow">Lịch hôm nay</p>
            <h2>Lịch hẹn hôm nay</h2>
            {appointments.length ? (
              <ul className="workspaceAppointmentList">
                {appointments.slice(0, 5).map((task) => <li key={task.id}><time>{timeOf(task.dueDate)}</time><Link href={task.href}>{task.title}</Link></li>)}
              </ul>
            ) : <p>Hôm nay không có lịch hẹn.</p>}
            {todayOrders(data.orders).length ? <p className="mutedText">{todayOrders(data.orders).length} lịch khởi hành / dịch vụ trong hôm nay.</p> : null}
            <Link className="workspaceGhostButton" href="/customer-care">Xem lịch biểu đầy đủ</Link>
          </section>

          <section className="workspaceCard panel">
            <p className="eyebrow">Phiếu chờ duyệt</p>
            <h2>Phiếu cần duyệt</h2>
            <WorkspaceTabs className="workspacePendingTabs" tabs={[
              { key: 'receipts', label: 'Phiếu thu', count: pendingReceipts.length, content: (
                <>
                  <div className="workspacePendingList">
                    {pendingReceipts.map((row) => <PendingReceipt key={row.id || row.receiptCode} row={row} />)}
                    {!pendingReceipts.length ? <p className="mutedText">Không có phiếu thu đang chờ.</p> : null}
                  </div>
                  <Link className="workspaceGhostButton" href="/finance?tab=receipts">Xem tất cả Phiếu thu</Link>
                </>
              ) },
              { key: 'payments', label: 'Phiếu chi', count: pendingPayments.length, content: (
                <>
                  <div className="workspacePendingList">
                    {pendingPayments.map((row) => <PendingPayment key={row.id || row.voucherCode} row={row} />)}
                    {!pendingPayments.length ? <p className="mutedText">Không có phiếu chi đang chờ.</p> : null}
                  </div>
                  <Link className="workspaceGhostButton" href="/finance?tab=payments">Xem tất cả Phiếu chi</Link>
                </>
              ) },
            ]} />
          </section>

          <section className="workspaceCard panel workspaceCorporateCard">
            <p className="eyebrow">Doanh nghiệp</p>
            <h2>Thông tin doanh nghiệp</h2>
            {company.name ? (
              <dl className="workspaceInfoList">
                <div><dt>Tên</dt><dd>{company.name}</dd></div>
                {company.address ? <div><dt>Địa chỉ</dt><dd>{company.address}</dd></div> : null}
                {company.phone ? <div><dt>Hotline</dt><dd>{company.phone}</dd></div> : null}
                {company.email ? <div><dt>Email</dt><dd>{company.email}</dd></div> : null}
                {company.website ? <div><dt>Website</dt><dd>{company.website}</dd></div> : null}
              </dl>
            ) : <p>Chưa cập nhật thông tin doanh nghiệp.</p>}
            <Link className="workspaceGhostButton" href="/settings">Xem thêm thông tin</Link>
          </section>
        </aside>

        <main className="workspaceMainStack">
          <section className="workspaceCard panel">
            <div className="sectionHeader">
              <div>
                <p className="eyebrow">Thông báo</p>
                <h2>Thông báo bạn cần quan tâm</h2>
              </div>
              <MarkAllReadButton disabled={!data.notifications.unread} />
            </div>
            <WorkspaceTabs tabs={[
              { key: 'all', label: 'Tất cả', count: notifications.length, content: <NotificationList rows={notifications} /> },
              { key: 'unread', label: 'Chưa đọc', count: data.notifications.unread, content: <NotificationList rows={notifications.filter((item) => !item.readAt)} /> },
              { key: 'comments', label: 'Bình luận', count: notifications.filter(isComment).length, content: <NotificationList rows={notifications.filter(isComment)} /> },
              { key: 'todo', label: 'Việc chờ xử lý', count: data.notifications.alertTotal, content: (
                <div className="workspaceNotificationList">
                  {data.notifications.alerts.map((alert) => (
                    <article key={alert.key}>
                      <span className="workspaceNotificationAvatar">{alert.count}</span>
                      <div><strong><Link href={alert.href}>{alert.label}</Link></strong></div>
                      <time />
                      <i />
                    </article>
                  ))}
                  {!data.notifications.alerts.length ? <p className="tableEmptyState">Không có việc chờ xử lý.</p> : null}
                </div>
              ) },
            ]} />
          </section>

          <section className="workspaceCard panel">
            <div className="workspaceCalendarHeader">
              <div><CalendarDays size={20} /><h2>Lịch khởi hành</h2></div>
              <strong>{monthTitle(today)}</strong>
              <Link href="/departure-schedule">Xem tháng</Link>
            </div>
            <CalendarGrid days={calendar} />
          </section>

          <section className="workspaceCard panel">
            <div className="sectionHeader"><h2>Công việc của tôi</h2></div>
            <WorkspaceTabs tabs={[
              { key: 'all', label: 'Tất cả', count: taskGroups.open.length, content: <TaskTable rows={taskGroups.open} /> },
              { key: 'tomorrow', label: 'Ngày mai', count: taskGroups.tomorrow.length, content: <TaskTable rows={taskGroups.tomorrow} /> },
              { key: 'overdue', label: 'Quá hạn', count: taskGroups.overdue.length, content: <TaskTable rows={taskGroups.overdue} /> },
              { key: 'done', label: 'Hoàn thành', count: taskGroups.done.length, content: <TaskTable rows={taskGroups.done} /> },
            ]} />
            <Link className="workspaceInlineLink" href="/operations">Xem tất cả công việc</Link>
          </section>
        </main>

        <aside className="workspaceDebtPanel">
          <section className="workspaceCard panel">
            <p className="eyebrow">Công nợ nổi bật</p>
            <h2>Công nợ khách hàng</h2>
            <div className="workspaceDebtList">
              {topDebts.map((row, index) => (
                <article key={row.id || row.name || index}>
                  <span>#{index + 1}</span>
                  <div><strong>{row.name || 'Khách hàng'}</strong><em>{row.phone || 'Chưa có số điện thoại'}</em></div>
                  <b>{money(row.balance)}</b>
                </article>
              ))}
              {!topDebts.length ? <p className="mutedText">Chưa có dòng công nợ khách hàng.</p> : null}
            </div>
            <Link className="workspaceGhostButton" href="/reports?tab=customer-debt">Xem tất cả công nợ</Link>
          </section>
        </aside>
      </div>
    </section>
  );
}

function InfoLine({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return <div><span>{label}</span><strong className={muted ? 'mutedText' : ''}>{value}</strong></div>;
}

function primaryReceiptTitle(row: WorkspaceReceipt) {
  return row.receiptName || row.payerName || row.customerName || row.receiptCode || row.code || 'Phiếu thu';
}
function secondaryReceiptInfo(row: WorkspaceReceipt) {
  const code = row.receiptCode || row.code || '';
  const party = row.payerName || row.customerName || '';
  const parts = [party, code ? `Mã: ${code}` : ''].filter(Boolean);
  return parts.length ? parts.join(' - ') : '-';
}

function PendingReceipt({ row }: { row: WorkspaceReceipt }) {
  return (
    <article>
      <CheckCircle2 size={18} />
      <div><strong>{primaryReceiptTitle(row)}</strong><span>{secondaryReceiptInfo(row)}</span></div>
      <b>{money(row.receiptAmount ?? row.amount ?? row.totalAmount)}</b>
      <em>Thu</em>
    </article>
  );
}

function CalendarGrid({ days }: { days: Array<{ date: Date; inMonth: boolean; orders: WorkspaceOrder[] }> }) {
  return (
    <div className="workspaceCalendarGrid">
      {weekDays.map((day) => <strong key={day}>{day}</strong>)}
      {days.map((day) => (
        <div key={day.date.toISOString()} className={day.inMonth ? '' : 'muted'}>
          <span>{day.date.getDate()}</span>
          {day.orders.slice(0, 3).map((order) => <p key={order.id || order.systemCode} title={`${order.type || 'Đơn'} - ${order.name || order.tourCode || ''}`}>{viType(order.type)} - {order.name || order.tourCode || order.systemCode}</p>)}
        </div>
      ))}
    </div>
  );
}

const taskStatusLabels: Record<string, string> = { PENDING: 'Chưa bắt đầu', IN_PROGRESS: 'Đang thực hiện', PROBLEM: 'Có vấn đề', DONE: 'Hoàn thành', CANCELLED: 'Hủy' };
const closedStatuses = new Set(['DONE', 'CANCELLED']);

function isPendingApproval(status?: string) {
  return !status || status === 'DRAFT' || status === 'PENDING';
}

function isComment(item: WorkspaceNotification) {
  return /MENTION|COMMENT/.test(item.kind);
}

function countStatus(tasks: WorkspaceTask[], statuses: string[]) {
  return tasks.filter((task) => statuses.includes(task.status)).length;
}

function groupTasks(tasks: WorkspaceTask[], today: Date) {
  const todayKey = dateKey(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const tomorrowKey = dateKey(tomorrow);
  const open = tasks.filter((task) => !closedStatuses.has(task.status));
  const dueKey = (task: WorkspaceTask) => (task.dueDate ? dateKey(new Date(task.dueDate)) : '');
  return {
    open,
    tomorrow: open.filter((task) => dueKey(task) === tomorrowKey),
    overdue: open.filter((task) => dueKey(task) && dueKey(task) < todayKey),
    done: tasks.filter((task) => task.status === 'DONE'),
  };
}

function TaskTable({ rows }: { rows: WorkspaceTask[] }) {
  return (
    <div className="fitTableWrap compactListTableWrap">
      <table className="fitTable compactListTable workspaceTaskTable">
        <thead><tr><th>STT</th><th>Công việc</th><th>Dự án</th><th>Hạn hoàn thành</th><th>Trạng thái</th></tr></thead>
        <tbody>
          {rows.slice(0, 10).map((task, index) => (
            <tr key={task.id}>
              <td>{index + 1}</td>
              <td><Link href={task.href}>{task.title}</Link></td>
              <td>{task.project}</td>
              <td>{task.dueDate ? shortDate(task.dueDate) : '-'}</td>
              <td><span className="statusPill statusPillNeutral">{taskStatusLabels[task.status] || task.status}</span></td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={5} className="tableEmptyState">Không có công việc.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}

function NotificationList({ rows }: { rows: WorkspaceNotification[] }) {
  return (
    <div className="workspaceNotificationList">
      {rows.slice(0, 10).map((item) => (
        <article key={item.id} className={item.readAt ? '' : 'unread'}>
          <span className="workspaceNotificationAvatar">{initials(item.title)}</span>
          <div><strong>{item.link ? <Link href={item.link}>{item.title}</Link> : item.title}</strong>{item.body ? <p>{item.body}</p> : null}</div>
          <time>{shortDate(item.createdAt)}</time>
          <i />
        </article>
      ))}
      {!rows.length ? <p className="tableEmptyState">Không có thông báo.</p> : null}
    </div>
  );
}

function PendingPayment({ row }: { row: WorkspacePayment }) {
  const code = row.voucherCode || row.code || '';
  const party = row.receiverName || row.supplierName || '';
  return (
    <article>
      <CheckCircle2 size={18} />
      <div><strong>{row.voucherName || party || code || 'Phiếu chi'}</strong><span>{[party, code ? `Mã: ${code}` : ''].filter(Boolean).join(' - ') || '-'}</span></div>
      <b>{money(row.paymentAmount ?? row.amount ?? row.totalAmount)}</b>
      <em>Chi</em>
    </article>
  );
}

function daysSince(value: string, today: Date) {
  const start = new Date(`${value.slice(0, 10)}T00:00:00`);
  const end = new Date(`${dateKey(today)}T00:00:00`);
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
}

function seniority(value: string, today: Date) {
  const start = new Date(`${value.slice(0, 10)}T00:00:00`);
  let months = (today.getFullYear() - start.getFullYear()) * 12 + today.getMonth() - start.getMonth();
  if (today.getDate() < start.getDate()) months -= 1;
  if (months < 1) return 'Dưới 1 tháng';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? `${years} năm` : '', rest ? `${rest} tháng` : ''].filter(Boolean).join(' ');
}

function timeOf(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
}

function calendarDays(base: Date, orders: WorkspaceOrder[]) {
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = dateKey(date);
    return {
      date,
      inMonth: date.getMonth() === base.getMonth(),
      orders: orders.filter((order) => dateKey(order.startDate) === key),
    };
  });
}

function todayOrders(orders: WorkspaceOrder[]) {
  return orders.filter((order) => dateKey(order.startDate) === dateKey(new Date()));
}

function dateKey(value?: string | Date | null) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function monthTitle(value: Date) {
  return `Tháng ${value.getMonth() + 1} / ${value.getFullYear()}`;
}

function shortDate(value?: string | null) {
  if (!value) return '-';
  const [year, month, day] = value.slice(0, 10).split('-');
  return day && month && year ? `${day}/${month}/${year}` : value.slice(0, 10);
}

function money(value: unknown) {
  return `${numberValue(value).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}đ`;
}

function numberValue(value: unknown) {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function initials(value?: string | null) {
  const text = (value || 'ST').trim();
  const parts = text.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : text.slice(0, 2)).toUpperCase();
}

function viType(value?: string | null) {
  const labels: Record<string, string> = {
    FIT_TOUR: 'Tour FIT',
    GIT_COMBO: 'Tour GIT',
    LANDTOUR: 'LandTour',
    HOTEL_BOOKING: 'Booking Hotel',
    SINGLE_SERVICE: 'Dịch vụ lẻ',
    FLIGHT_ORDER: 'Vé máy bay',
    GROUP_FLIGHT: 'Vé máy bay đoàn',
  };
  return labels[value || ''] || value || 'Đơn';
}
