export type ConflictSchedule = { id: string; startDate: Date | string; endDate: Date | string; status: string };

export function findScheduleConflicts(schedules: ConflictSchedule[]) {
  const conflicts: Array<{ scheduleIds: [string, string] }> = [];
  const active = schedules.filter((schedule) => schedule.status !== 'CANCELLED' && schedule.status !== 'AVAILABLE');
  for (let index = 0; index < active.length; index += 1) {
    for (let next = index + 1; next < active.length; next += 1) {
      const left = active[index];
      const right = active[next];
      if (new Date(left.startDate) < new Date(right.endDate) && new Date(right.startDate) < new Date(left.endDate)) {
        conflicts.push({ scheduleIds: [left.id, right.id] });
      }
    }
  }
  return conflicts;
}
