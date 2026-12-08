/**
 * Group flight orders (vé máy bay đoàn): seats held with an airline move through three deadlines.
 * Deposit to the airline, passenger names, then ticketing. Each step is done, overdue, due soon (3 days) or upcoming.
 */
export type GroupFlightStepKey = 'deposit' | 'names' | 'ticket';
export type GroupFlightStepState = 'done' | 'overdue' | 'soon' | 'upcoming' | 'unset';

export type GroupFlightInput = {
  seatTotal?: number | string | null;
  depositAmount?: number | string | null;
  paidCost?: number | string | null;
  depositDeadline?: string | null;
  nameDeadline?: string | null;
  ticketDeadline?: string | null;
  ticketStatus?: string | null;
  /** Passengers entered on the order. */
  named: number;
  /** Passengers with a ticket number; unknown in the list view. */
  ticketed?: number;
};

export type GroupFlightStep = {
  key: GroupFlightStepKey;
  label: string;
  deadline: string | null;
  daysLeft: number | null;
  state: GroupFlightStepState;
  detail: string;
};

const DAY = 24 * 60 * 60 * 1000;
const SOON_DAYS = 3;
const num = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const money = (value: number) => new Intl.NumberFormat('vi-VN').format(Math.round(value));

function startOfDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function stepState(done: boolean, deadline: string | null | undefined, now: Date): { state: GroupFlightStepState; daysLeft: number | null } {
  const at = deadline ? new Date(deadline) : null;
  const daysLeft = at && !Number.isNaN(at.getTime()) ? Math.round((startOfDay(at) - startOfDay(now)) / DAY) : null;
  if (done) return { state: 'done', daysLeft };
  if (daysLeft === null) return { state: 'unset', daysLeft };
  if (daysLeft < 0) return { state: 'overdue', daysLeft };
  if (daysLeft <= SOON_DAYS) return { state: 'soon', daysLeft };
  return { state: 'upcoming', daysLeft };
}

export function groupFlightSteps(input: GroupFlightInput, now = new Date()): GroupFlightStep[] {
  const seats = num(input.seatTotal);
  const deposit = num(input.depositAmount);
  const paid = num(input.paidCost);
  const depositDone = deposit > 0 ? paid >= deposit : paid > 0;
  const namesDone = seats > 0 ? input.named >= seats : input.named > 0;
  const ticketDone = input.ticketStatus === 'ISSUED' || (input.ticketed !== undefined && input.named > 0 && input.ticketed >= input.named);
  const steps: Array<Omit<GroupFlightStep, 'state' | 'daysLeft'> & { done: boolean }> = [
    { key: 'deposit', label: 'Đặt cọc hãng', deadline: input.depositDeadline ?? null, done: depositDone, detail: deposit > 0 ? `Đã chi ${money(paid)} / cọc ${money(deposit)}` : `Đã chi ${money(paid)}` },
    { key: 'names', label: 'Điền tên', deadline: input.nameDeadline ?? null, done: namesDone, detail: seats > 0 ? `${input.named}/${seats} tên` : `${input.named} tên` },
    { key: 'ticket', label: 'Xuất vé', deadline: input.ticketDeadline ?? null, done: ticketDone, detail: input.ticketed === undefined ? (ticketDone ? 'Đã xuất vé' : 'Chưa xuất vé') : `${input.ticketed}/${input.named} số vé` },
  ];
  return steps.map(({ done, ...step }) => ({ ...step, ...stepState(done, step.deadline, now) }));
}

/** The earliest step still open that has a deadline, for the list column. */
export function nextGroupFlightDeadline(steps: GroupFlightStep[]) {
  return steps
    .filter((step) => step.state !== 'done' && step.daysLeft !== null)
    .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0))[0] ?? null;
}

export function groupFlightDeadlineText(step: GroupFlightStep) {
  if (step.state === 'done') return `${step.label}: xong`;
  if (step.daysLeft === null) return `${step.label}: chưa đặt hạn`;
  if (step.daysLeft < 0) return `${step.label}: quá hạn ${-step.daysLeft} ngày`;
  if (step.daysLeft === 0) return `${step.label}: hôm nay`;
  return `${step.label}: còn ${step.daysLeft} ngày`;
}
