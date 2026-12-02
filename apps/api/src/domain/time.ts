import { DateTime, IANAZone } from "luxon";

export const isValidZone = (zone: string) => IANAZone.isValidZone(zone);
export const utcGrid = (instant: string): boolean => {
  const dt = DateTime.fromISO(instant, { setZone: true, zone: "utc" });
  return dt.isValid && dt.toUTC().toISO({ suppressMilliseconds: false }) === instant &&
    dt.minute % 30 === 0 && dt.second === 0 && dt.millisecond === 0;
};
export const startOfParentDateUtc = (date: string, zone: string) =>
  DateTime.fromISO(date, { zone }).startOf("day").toUTC().toISO({ suppressMilliseconds: false })!;
export const mentorLocalDate = (utc: string, zone: string) =>
  DateTime.fromISO(utc, { setZone: true }).setZone(zone).toISODate()!;
export const formatLocal = (utc: string, zone: string) =>
  DateTime.fromISO(utc, { setZone: true }).setZone(zone).toFormat("yyyy-MM-dd HH:mm ZZZZ (z)");

export function eligibilityForInterval(mentor: { timezone: string; windows: { weekday: number; start: string; end: string }[] }, startUtc: string) {
  const start = DateTime.fromISO(startUtc, { setZone: true });
  const end = start.plus({ minutes: 30 });
  const localStart = start.setZone(mentor.timezone);
  const localEnd = end.setZone(mentor.timezone);
  if (!localStart.isValid || !localEnd.isValid) return false;
  if (localStart.toISODate() !== localEnd.toISODate()) return false;
  const weekday = localStart.weekday;
  return mentor.windows.some(w => w.weekday === weekday &&
    localStart.toFormat("HH:mm") >= w.start && localEnd.toFormat("HH:mm") <= w.end);
}
