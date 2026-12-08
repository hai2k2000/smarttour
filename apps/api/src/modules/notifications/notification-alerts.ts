/**
 * Live to-do counts for the topbar bell. They are computed from current data on each request (nothing stored),
 * so they disappear by themselves once the work is done.
 */
export const ALERT_SOON_DAYS = 3;
const DAY = 24 * 60 * 60 * 1000;

export type NotificationAlert = { key: string; label: string; count: number; href: string; tone: 'danger' | 'warning' | 'info' };

/** Vietnam calendar day number, so "today" matches what staff see on the order form. */
function vnDay(value: Date) {
  return Math.floor((value.getTime() + 7 * 60 * 60 * 1000) / DAY);
}

export type GroupFlightAlertInput = {
  seatTotal: number;
  depositAmount: number | null;
  paidCost: number;
  depositDeadline: Date | null;
  nameDeadline: Date | null;
  ticketDeadline: Date | null;
  ticketStatus: string | null;
  named: number;
};

/**
 * Same rules as the group flight form (orders/[type]/group-flight.ts): a step is open until the deposit is paid,
 * every seat has a name, or tickets are issued. Returns 'overdue', 'soon' (within 3 days) or null.
 */
export function groupFlightUrgency(order: GroupFlightAlertInput, now = new Date()): 'overdue' | 'soon' | null {
  const deposit = order.depositAmount ?? 0;
  const steps: Array<{ deadline: Date | null; done: boolean }> = [
    { deadline: order.depositDeadline, done: deposit > 0 ? order.paidCost >= deposit : order.paidCost > 0 },
    { deadline: order.nameDeadline, done: order.seatTotal > 0 ? order.named >= order.seatTotal : order.named > 0 },
    { deadline: order.ticketDeadline, done: order.ticketStatus === 'ISSUED' },
  ];
  const today = vnDay(now);
  let urgency: 'overdue' | 'soon' | null = null;
  for (const step of steps) {
    if (step.done || !step.deadline) continue;
    const daysLeft = vnDay(step.deadline) - today;
    if (daysLeft < 0) return 'overdue';
    if (daysLeft <= ALERT_SOON_DAYS) urgency = 'soon';
  }
  return urgency;
}
