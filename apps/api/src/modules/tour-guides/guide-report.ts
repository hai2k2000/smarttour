/** Guide activity report: tours, guiding days, guests and customer score per guide in a period (TourKit "Báo cáo HDV"). */

const DAY = 24 * 60 * 60 * 1000;
const VN_OFFSET = 7 * 60 * 60 * 1000;

export type ReportGuide = { id: string; guideCode: string; fullName: string; phone: string | null; languages: string[] };
export type ReportSchedule = {
  guideId: string;
  startDate: Date | string;
  endDate: Date | string;
  status: string;
  orderId: string | null;
  pax: number;
};
export type ReportFeedback = { orderId: string; score: number | null };

/** Vietnam calendar days a schedule covers inside [from, to). End is exclusive. */
export function guideDays(schedule: { startDate: Date | string; endDate: Date | string }, from: Date, to: Date) {
  const rawStart = new Date(schedule.startDate).getTime();
  // A same-instant schedule (one-day tour saved with start = end) still covers its day.
  const rawEnd = Math.max(new Date(schedule.endDate).getTime(), rawStart + 1);
  const start = Math.max(rawStart, from.getTime());
  const end = Math.min(rawEnd, to.getTime());
  const days = new Set<string>();
  if (end <= start) return days;
  for (let t = Math.floor((start + VN_OFFSET) / DAY) * DAY; t < end + VN_OFFSET; t += DAY) days.add(new Date(t).toISOString().slice(0, 10));
  return days;
}

/** Schedules that count as work: everything except AVAILABLE (free) and CANCELLED. */
export const WORKING_STATUSES = ['BUSY', 'CONFIRMED', 'OPERATING', 'COMPLETED'];

export function guideActivityReport(guides: ReportGuide[], schedules: ReportSchedule[], feedbacks: ReportFeedback[], from: Date, to: Date) {
  const periodDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY));
  const scoresByOrder = new Map<string, number[]>();
  for (const feedback of feedbacks) {
    if (feedback.score == null) continue;
    scoresByOrder.set(feedback.orderId, [...(scoresByOrder.get(feedback.orderId) || []), feedback.score]);
  }
  const rows = guides.map((guide) => {
    const own = schedules.filter((row) => row.guideId === guide.id && WORKING_STATUSES.includes(row.status));
    const days = new Set<string>();
    for (const row of own) for (const day of guideDays(row, from, to)) days.add(day);
    const orderIds = [...new Set(own.map((row) => row.orderId).filter((id): id is string => Boolean(id)))];
    const pax = orderIds.reduce((sum, id) => sum + (own.find((row) => row.orderId === id)?.pax || 0), 0);
    const scores = orderIds.flatMap((id) => scoresByOrder.get(id) || []);
    const average = scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : null;
    return {
      guideId: guide.id,
      guideCode: guide.guideCode,
      fullName: guide.fullName,
      phone: guide.phone,
      languages: guide.languages,
      tours: orderIds.length,
      otherSchedules: own.filter((row) => !row.orderId).length,
      daysGuided: days.size,
      utilization: Math.round((days.size / periodDays) * 1000) / 10,
      guests: pax,
      feedbackCount: scores.length,
      averageScore: average,
    };
  });
  rows.sort((a, b) => b.daysGuided - a.daysGuided || b.tours - a.tours || a.fullName.localeCompare(b.fullName));
  const scored = rows.filter((row) => row.averageScore != null);
  return {
    periodDays,
    rows,
    totals: {
      guides: rows.length,
      activeGuides: rows.filter((row) => row.daysGuided > 0).length,
      tours: rows.reduce((sum, row) => sum + row.tours, 0),
      daysGuided: rows.reduce((sum, row) => sum + row.daysGuided, 0),
      guests: rows.reduce((sum, row) => sum + row.guests, 0),
      averageScore: scored.length ? Math.round((scored.reduce((sum, row) => sum + (row.averageScore as number), 0) / scored.length) * 10) / 10 : null,
    },
  };
}
