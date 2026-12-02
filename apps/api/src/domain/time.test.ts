import { DateTime } from "luxon";
import { eligibilityForInterval, isValidZone, mentorLocalDate, utcGrid } from "./time.js";

test("validates IANA zones and canonical UTC grid", () => {
  expect(isValidZone("America/New_York")).toBe(true);
  expect(isValidZone("America/Phoenix")).toBe(true);
  expect(isValidZone("Asia/Kolkata")).toBe(true);
  expect(isValidZone("Mars/Olympus")).toBe(false);
  expect(utcGrid("2026-12-02T16:00:00.000Z")).toBe(true);
  expect(utcGrid("2026-12-02T16:15:00.000Z")).toBe(false);
});

test("New York fall repeated hour is represented by distinct instants", () => {
  expect(DateTime.fromISO("2026-11-01T05:30:00.000Z", { setZone:true }).setZone("America/New_York").toFormat("HH:mm ZZZZ"))
    .toBe("01:30 EDT");
  expect(DateTime.fromISO("2026-11-01T06:30:00.000Z", { setZone:true }).setZone("America/New_York").toFormat("HH:mm ZZZZ"))
    .toBe("01:30 EST");
});

test("mentor local rollover uses mentor zone", () => {
  expect(mentorLocalDate("2026-12-02T18:30:00.000Z", "Asia/Kolkata")).toBe("2026-12-03");
});

test("schedule honors boundaries and rejects midnight crossing", () => {
  const mentor = { timezone:"Asia/Kolkata", windows:[{weekday:4,start:"09:00",end:"17:00"}] };
  expect(eligibilityForInterval(mentor, "2026-12-03T03:30:00.000Z")).toBe(true);
  expect(eligibilityForInterval(mentor, "2026-12-03T03:00:00.000Z")).toBe(false);
  expect(eligibilityForInterval(mentor, "2026-12-03T12:00:00.000Z")).toBe(false);
});
