export type ReminderLevel = 'SOS' | 'LEVEL1' | 'TODAY' | 'SOON' | 'ON_TIME';
export type DateRange = { gte?: Date; lt?: Date };
const DAY = 86_400_000;
function vietnamDay(value: Date): Date { const utc = value.getTime() + 7 * 60 * 60 * 1000; const d = new Date(utc); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
export function reminderDays(dueAt: Date, now = new Date()): number { return Math.floor((vietnamDay(now).getTime() - vietnamDay(dueAt).getTime()) / DAY); }
export function reminderLevel(dueAt: Date, now = new Date(), slaDays = 3): ReminderLevel { const days = reminderDays(dueAt, now); return days > slaDays ? 'SOS' : days >= 1 ? 'LEVEL1' : days === 0 ? 'TODAY' : days >= -3 ? 'SOON' : 'ON_TIME'; }
export function reminderRange(level: ReminderLevel, now = new Date(), slaDays = 3): DateRange { const today = vietnamDay(now); const add = (days: number) => new Date(today.getTime() + days * DAY - 7 * 60 * 60 * 1000); if (level === 'SOS') return { lt: add(-slaDays) }; if (level === 'LEVEL1') return { gte: add(-slaDays), lt: add(0) }; if (level === 'TODAY') return { gte: add(0), lt: add(1) }; if (level === 'SOON') return { gte: add(1), lt: add(4) }; return { gte: add(4) }; }
