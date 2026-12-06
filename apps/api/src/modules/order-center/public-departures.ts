// Pure helpers for the public departure schedule, kept free of Nest/Prisma so a contract script can run them.
export type SeatInfo = { seatTotal: number; seatSold: number; seatHeld: number };

export function seatsLeft(order: SeatInfo) {
  return Math.max(0, order.seatTotal - order.seatSold - order.seatHeld);
}

// seatTotal 0 means the operator did not cap seats, so the departure stays open.
export function isFull(order: SeatInfo) {
  return order.seatTotal > 0 && seatsLeft(order) === 0;
}

// Start of the current day in Vietnam (UTC+7), as a UTC instant.
export function vietnamTodayStart(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - 7 * 60 * 60 * 1000);
}
