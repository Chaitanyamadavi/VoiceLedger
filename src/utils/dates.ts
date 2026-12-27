import { LedgerError } from './money.ts';

const pad = (n: number) => String(n).padStart(2, '0');
export const localDay = (date = new Date()) =>
  [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
export const calendarDate = (day: string) => new Date(day + 'T12:00:00');
export const offsetDay = (day: string, n: number) => {
  const d = calendarDate(day);
  d.setDate(d.getDate() + n);
  return localDay(d);
};
export function validDay(day: string) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(day) && localDay(calendarDate(day)) === day;
}
export function occurrence(day = localDay()) {
  if (!validDay(day) || day > localDay())
    throw new LedgerError('Enter a real date up to today as YYYY-MM-DD.');
  return day;
}
export function monthStart(day: string, offset = 0) {
  const d = calendarDate(day);
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return localDay(d);
}
export function calendarDays(day: string) {
  const first = monthStart(day);
  const start = offsetDay(first, -((calendarDate(first).getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => offsetDay(start, i));
}
export type Range = { start: string; end: string };
export function period(key: string, today = localDay()): Range {
  const monday = offsetDay(today, -((calendarDate(today).getDay() + 6) % 7));
  switch (key) {
    case 'all':
      return { start: '1000-01-01', end: today };
    case 'yesterday':
      return { start: offsetDay(today, -1), end: offsetDay(today, -1) };
    case 'this week':
      return { start: monday, end: today };
    case 'last week':
      return { start: offsetDay(monday, -7), end: offsetDay(monday, -1) };
    case 'this month':
      return { start: monthStart(today), end: today };
    case 'last month':
      return { start: monthStart(today, -1), end: offsetDay(monthStart(today), -1) };
    case 'this year':
      return { start: today.slice(0, 4) + '-01-01', end: today };
    default:
      return { start: today, end: today };
  }
}
export function dayLabel(day: string, locale = 'en-IN') {
  return calendarDate(day).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
