/** Pure rules for the vehicle schedule: clashes, document expiry and the usage report. */

export const VEHICLE_EXPIRY_ALERT_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export type ScheduleSpan = { id: string; vehicleId?: string | null; startAt: Date | string; endAt: Date | string; status: string };

/** Statuses that hold a vehicle. Pending requests don't block a car until approved. */
export const BLOCKING_STATUSES = ['APPROVED', 'COMPLETED'];

export function overlaps(left: { startAt: Date | string; endAt: Date | string }, right: { startAt: Date | string; endAt: Date | string }) {
  return new Date(left.startAt) < new Date(right.endAt) && new Date(right.startAt) < new Date(left.endAt);
}

/** Approved trips of the same vehicle that overlap the candidate. */
export function findVehicleClashes(candidate: ScheduleSpan, others: ScheduleSpan[]) {
  return others.filter(
    (other) =>
      other.id !== candidate.id &&
      !!candidate.vehicleId &&
      other.vehicleId === candidate.vehicleId &&
      BLOCKING_STATUSES.includes(other.status) &&
      overlaps(candidate, other),
  );
}

export type ExpiryState = 'expired' | 'soon' | 'ok' | 'none';

export function expiryState(date: Date | string | null | undefined, now = new Date(), days = VEHICLE_EXPIRY_ALERT_DAYS): ExpiryState {
  if (!date) return 'none';
  const at = new Date(date).getTime();
  if (at < now.getTime()) return 'expired';
  if (at <= now.getTime() + days * DAY) return 'soon';
  return 'ok';
}

export function vehicleExpiry(vehicle: { registrationExpiry?: Date | string | null; insuranceExpiry?: Date | string | null }, now = new Date()) {
  const registration = expiryState(vehicle.registrationExpiry, now);
  const insurance = expiryState(vehicle.insuranceExpiry, now);
  const rank = { expired: 2, soon: 1, ok: 0, none: 0 } as const;
  const worst = rank[registration] >= rank[insurance] ? registration : insurance;
  return { registration, insurance, worst };
}

/** Calendar days (in UTC+7, Vietnam) a trip covers inside [from, to). */
export function usedDays(trip: { startAt: Date | string; endAt: Date | string }, from: Date, to: Date) {
  const offset = 7 * 60 * 60 * 1000;
  const start = Math.max(new Date(trip.startAt).getTime(), from.getTime());
  const end = Math.min(new Date(trip.endAt).getTime(), to.getTime());
  if (end <= start) return new Set<string>();
  const days = new Set<string>();
  for (let t = Math.floor((start + offset) / DAY) * DAY; t < end + offset; t += DAY) {
    days.add(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

export type ReportVehicle = { id: string; plateNumber: string; name?: string | null; seats: number; ownership: string };
export type ReportTrip = { vehicleId: string | null; startAt: Date | string; endAt: Date | string; revenue: number; cost: number; passengers?: number | null };

export function vehicleUsageReport(vehicles: ReportVehicle[], trips: ReportTrip[], from: Date, to: Date) {
  const periodDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY));
  const rows = vehicles.map((vehicle) => {
    const own = trips.filter((trip) => trip.vehicleId === vehicle.id);
    const days = new Set<string>();
    for (const trip of own) for (const day of usedDays(trip, from, to)) days.add(day);
    const revenue = own.reduce((sum, trip) => sum + trip.revenue, 0);
    const cost = own.reduce((sum, trip) => sum + trip.cost, 0);
    const passengers = own.reduce((sum, trip) => sum + (trip.passengers || 0), 0);
    return {
      vehicleId: vehicle.id,
      plateNumber: vehicle.plateNumber,
      name: vehicle.name ?? null,
      seats: vehicle.seats,
      ownership: vehicle.ownership,
      trips: own.length,
      daysUsed: days.size,
      utilization: Math.round((days.size / periodDays) * 1000) / 10,
      passengers,
      revenue,
      cost,
      profit: revenue - cost,
    };
  });
  const totals = rows.reduce(
    (sum, row) => ({ trips: sum.trips + row.trips, daysUsed: sum.daysUsed + row.daysUsed, revenue: sum.revenue + row.revenue, cost: sum.cost + row.cost, profit: sum.profit + row.profit }),
    { trips: 0, daysUsed: 0, revenue: 0, cost: 0, profit: 0 },
  );
  return { periodDays, rows: rows.sort((a, b) => b.daysUsed - a.daysUsed || b.revenue - a.revenue), totals };
}
