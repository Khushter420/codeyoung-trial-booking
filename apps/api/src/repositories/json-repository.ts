import { randomUUID, createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { DateTime, Interval } from "luxon";
import type { Db, Booking, Mentor, OutboxItem } from "../domain/types.js";
import { AppError } from "../domain/errors.js";
import { eligibilityForInterval, mentorLocalDate } from "../domain/time.js";

export type Clock = () => Date;

export class JsonRepository {
  private snapshot!: Db;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private file: string, private seedFile: string, private clock: Clock = () => new Date()) {}

  async initialize() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const text = await fs.readFile(this.file, "utf8");
      this.snapshot = JSON.parse(text) as Db;
    } catch (error: any) {
      if (error.code !== "ENOENT") throw new Error(`Cannot read local database: ${error.message}`);
      const seed = JSON.parse(await fs.readFile(this.seedFile, "utf8")) as Db;
      this.validateDb(seed);
      await this.atomicWrite(seed);
    }
  }

  getSnapshot(): Db { return this.snapshot; }

  private validateDb(db: Db) {
    if (!Array.isArray(db.mentors) || db.mentors.length !== 10) throw new Error("Invalid seed: expected exactly 10 mentors");
    if (!db.bookings || !db.reservations || !db.dailyQuotas || !db.parentSlotGuards || !db.idempotency || !Array.isArray(db.outbox))
      throw new Error("Invalid local database schema");
  }

  private async readCommitted() {
    const text = await fs.readFile(this.file, "utf8");
    return JSON.parse(text) as Db;
  }

  private async atomicWrite(db: Db) {
    const dir = path.dirname(this.file);
    const tmp = path.join(dir, `.${path.basename(this.file)}.${process.pid}.${randomUUID()}.tmp`);
    try {
      await fs.writeFile(tmp, JSON.stringify(db, null, 2), { encoding: "utf8", flag: "wx" });
      await fs.rename(tmp, this.file);
      this.snapshot = db;
    } catch (error) {
      await fs.unlink(tmp).catch(() => {});
      throw error;
    }
  }

  private mutate<T>(operation: (db: Db) => Promise<T> | T): Promise<T> {
    const run = async () => {
      try {
        const db = await this.readCommitted();
        const result = await operation(db);
        this.snapshot = db;
        return result;
      } catch (error) {
        throw error;
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  availability(date: string, timezone: string) {
    const now = DateTime.fromJSDate(this.clock(), { zone: "utc" });
    const day = DateTime.fromISO(date, { zone: timezone });
    if (!day.isValid) throw new AppError(400, "INVALID_INPUT", "Invalid date");
    const today = now.setZone(timezone).startOf("day");
    const horizon = today.plus({ days: 14 }).startOf("day");
    if (day.startOf("day") < today || day.startOf("day") >= horizon) {
      throw new AppError(400, "INVALID_INPUT", "Date is outside the booking horizon");
    }
    const start = day.startOf("day").toUTC();
    const end = day.plus({ days: 1 }).startOf("day").toUTC();
    const lead = now.plus({ minutes: 30 });
    const slots = new Map<string, { startAt: string; endAt: string; localLabel: string }>();
    for (let cursor = start; cursor < end; cursor = cursor.plus({ minutes: 30 })) {
      const startAt = cursor.toUTC().toISO({ suppressMilliseconds: false })!;
      if (cursor < lead) continue;
      const eligible = this.snapshot.mentors.filter(m => m.active && eligibilityForInterval(m, startAt));
      for (const mentor of eligible) {
        const localDate = mentorLocalDate(startAt, mentor.timezone);
        const key = `${mentor.id}:${localDate}`;
        if ((this.snapshot.dailyQuotas[key] ?? 0) >= 2) continue;
        if (this.snapshot.reservations[`${mentor.id}:${startAt}`]) continue;
      }
      if (eligible.length && eligible.some(m => {
        const localDate = mentorLocalDate(startAt, m.timezone);
        return (this.snapshot.dailyQuotas[`${m.id}:${localDate}`] ?? 0) < 2 &&
          !this.snapshot.reservations[`${m.id}:${startAt}`];
      })) {
        const dt = cursor.setZone(timezone);
        const endLocal = cursor.plus({ minutes: 30 }).setZone(timezone);
        slots.set(startAt, {
          startAt,
          endAt: cursor.plus({ minutes: 30 }).toUTC().toISO({ suppressMilliseconds: false })!,
          localLabel: `${dt.toFormat("HH:mm")}-${endLocal.toFormat("HH:mm")} ${dt.offsetNameShort}`
        });
      }
    }
    const values = [...slots.values()];
    let alternatives: typeof values = [];
    if (!values.length) alternatives = this.findAlternatives(day, timezone);
    return { date, timezone, slots: values, alternatives };
  }

  private findAlternatives(day: DateTime, timezone: string) {
    const now = DateTime.fromJSDate(this.clock(), { zone: "utc" });
    const today = now.setZone(timezone).startOf("day");
    const horizon = today.plus({ days: 14 }).startOf("day");
    const found = new Map<string, { startAt: string; endAt: string; localLabel: string }>();
    for (let d = day.startOf("day"); d < horizon; d = d.plus({ days: 1 })) {
      const start = d.startOf("day").toUTC();
      const end = d.plus({ days: 1 }).startOf("day").toUTC();
      for (let cursor = start; cursor < end; cursor = cursor.plus({ minutes: 30 })) {
        if (cursor < now.plus({ minutes: 30 })) continue;
        const startAt = cursor.toUTC().toISO({ suppressMilliseconds: false })!;
        const available = this.snapshot.mentors.some(m => m.active &&
          eligibilityForInterval(m, startAt) &&
          (this.snapshot.dailyQuotas[`${m.id}:${mentorLocalDate(startAt, m.timezone)}`] ?? 0) < 2 &&
          !this.snapshot.reservations[`${m.id}:${startAt}`]);
        if (available) {
          const dt = cursor.setZone(timezone);
          found.set(startAt, {
            startAt,
            endAt: cursor.plus({ minutes: 30 }).toUTC().toISO({ suppressMilliseconds: false })!,
            localLabel: `${dt.toFormat("ccc, MMM d HH:mm")} ${dt.offsetNameShort}`
          });
          if (found.size >= 3) return [...found.values()];
        }
      }
    }
    return [...found.values()];
  }

  book(input: { parentName: string; parentEmail: string; parentTimezone: string; startAt: string }, key: string) {
    const normalizedEmail = input.parentEmail.trim().toLowerCase();
    const hashEmail = createHash("sha256").update(normalizedEmail).digest("hex");
    const requestHash = createHash("sha256").update(JSON.stringify({
      parentName: input.parentName.trim(),
      parentEmail: normalizedEmail,
      parentTimezone: input.parentTimezone,
      startAt: input.startAt
    })).digest("hex");
    return this.mutate(async db => {
      const existing = db.idempotency[key];
      if (existing) {
        if (existing.requestHash !== requestHash) throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was used with different booking details");
        return { status: 200, booking: db.bookings[existing.bookingId] };
      }

      const start = DateTime.fromISO(input.startAt, { setZone: true });
      const now = DateTime.fromJSDate(this.clock(), { zone: "utc" });
      if (!start.isValid || start.second !== 0 || start.millisecond !== 0 || start.minute % 30 !== 0 ||
          start.toUTC().toISO({ suppressMilliseconds: false }) !== input.startAt)
        throw new AppError(400, "INVALID_INPUT", "startAt must be a canonical UTC 30-minute grid instant");
      if (start.toUTC() < now.plus({ minutes: 30 }))
        throw new AppError(400, "INVALID_INPUT", "Booking must be at least 30 minutes ahead");
      const parentDay = start.setZone(input.parentTimezone).startOf("day");
      const today = now.setZone(input.parentTimezone).startOf("day");
      if (parentDay < today || parentDay >= today.plus({ days: 14 }).startOf("day"))
        throw new AppError(400, "INVALID_INPUT", "Booking is outside the allowed horizon");

      const guard = db.parentSlotGuards[`${hashEmail}:${input.startAt}`];
      if (guard) throw new AppError(409, "DUPLICATE_BOOKING", "A booking already exists for this parent and slot");

      const eligible: Mentor[] = [];
      for (const mentor of db.mentors) {
        if (!mentor.active || !eligibilityForInterval(mentor, input.startAt)) continue;
        const localDate = mentorLocalDate(input.startAt, mentor.timezone);
        if ((db.dailyQuotas[`${mentor.id}:${localDate}`] ?? 0) >= 2) continue;
        if (db.reservations[`${mentor.id}:${input.startAt}`]) continue;
        eligible.push(mentor);
      }
      if (!eligible.length) {
        throw new AppError(409, "SLOT_UNAVAILABLE", "No mentors are available at this time");
      }
      eligible.sort((a, b) => {
        const da = db.dailyQuotas[`${a.id}:${mentorLocalDate(input.startAt, a.timezone)}`] ?? 0;
        const dbb = db.dailyQuotas[`${b.id}:${mentorLocalDate(input.startAt, b.timezone)}`] ?? 0;
        return da - dbb || a.id.localeCompare(b.id);
      });
      const mentor = eligible[0];
      const localDate = mentorLocalDate(input.startAt, mentor.timezone);
      const quotaKey = `${mentor.id}:${localDate}`;
      const bookingId = randomUUID();
      const endAt = start.plus({ minutes: 30 }).toUTC().toISO({ suppressMilliseconds: false })!;
      const meetingUrl = `https://example.com/demo/${bookingId}`;
      const booking: Booking = {
        id: bookingId, parentName: input.parentName.trim(), parentEmailHash: hashEmail,
        parentTimezone: input.parentTimezone, mentorId: mentor.id, mentorName: mentor.name,
        startAt: input.startAt, endAt, mentorLocalDate: localDate, meetingUrl,
        createdAt: now.toUTC().toISO({ suppressMilliseconds: false })!
      };
      db.bookings[bookingId] = booking;
      db.reservations[`${mentor.id}:${input.startAt}`] = bookingId;
      db.dailyQuotas[quotaKey] = (db.dailyQuotas[quotaKey] ?? 0) + 1;
      db.parentSlotGuards[`${hashEmail}:${input.startAt}`] = bookingId;
      db.idempotency[key] = { requestHash, bookingId };
      db.outbox.push(
        { id: randomUUID(), bookingId, role: "PARENT", recipient: normalizedEmail, status: "PENDING", attempts: 0,
          nextAttemptAt: now.toUTC().toISO({ suppressMilliseconds: false })!, payload: {} },
        { id: randomUUID(), bookingId, role: "MENTOR", recipient: mentor.email, status: "PENDING", attempts: 0,
          nextAttemptAt: now.toUTC().toISO({ suppressMilliseconds: false })!, payload: {} }
      );
      await this.atomicWrite(db);
      return { status: 201, booking };
    });
  }

  async claimOutbox(id: string) {
    return this.mutate(async db => {
      const item = db.outbox.find(x => x.id === id);
      if (!item || item.status === "SENT" || item.status === "FAILED") return null;
      const now = DateTime.fromJSDate(this.clock(), { zone: "utc" });
      if (item.status === "PENDING" && DateTime.fromISO(item.nextAttemptAt) <= now ||
          item.status === "PROCESSING" && item.leaseUntil && DateTime.fromISO(item.leaseUntil) <= now) {
        item.status = "PROCESSING"; item.claimToken = randomUUID(); item.attempts += 1;
        item.leaseUntil = now.plus({ minutes: 5 }).toUTC().toISO({ suppressMilliseconds: false })!;
        await this.atomicWrite(db);
        return item;
      }
      return null;
    });
  }

  async finalizeOutbox(id: string, claimToken: string, sent: boolean) {
    return this.mutate(async db => {
      const item = db.outbox.find(x => x.id === id);
      if (!item || item.claimToken !== claimToken || item.status !== "PROCESSING") return false;
      const now = DateTime.fromJSDate(this.clock(), { zone: "utc" });
      if (sent) {
        item.status = "SENT";
      } else {
        const delayMinutes = [1, 2, 4, 8, 16][Math.min(item.attempts - 1, 4)];
        if (item.attempts >= 5) item.status = "FAILED";
        else item.status = "PENDING";
        item.nextAttemptAt = now.plus({ minutes: delayMinutes }).toUTC().toISO({ suppressMilliseconds: false })!;
      }
      delete item.claimToken;
      delete item.leaseUntil;
      await this.atomicWrite(db);
      return true;
    });
  }

  async updateMentors(mentors: Mentor[]) {
    return this.mutate(async db => {
      db.mentors = mentors;
      await this.atomicWrite(db);
    });
  }
}
