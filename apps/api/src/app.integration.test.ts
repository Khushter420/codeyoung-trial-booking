import { mkdtemp, copyFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { JsonRepository } from "./repositories/json-repository.js";
import { createApp } from "./app.js";

describe("local JSON booking integration", () => {
  let dir: string;
  let file: string;
  let repository: JsonRepository;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "codeyoung-"));
    file = path.join(dir, "db.json");
    await copyFile(path.resolve(process.cwd(), "../../data/seed.json"), path.join(dir, "seed.json"));
    repository = new JsonRepository(file, path.join(dir, "seed.json"), () => new Date("2026-12-02T00:00:00.000Z"));
    await repository.initialize();
    app = createApp({ repository, corsOrigin: "*" });
  });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  test("fresh seed has ten mentors and booking creates invariants", async () => {
    expect(repository.getSnapshot().mentors).toHaveLength(10);
    const response = await request(app).post("/api/v1/bookings")
      .set("Idempotency-Key", "123e4567-e89b-42d3-a456-426614174000")
      .send({ parentName:"Alex Example", parentEmail:" Alex@Example.com ", parentTimezone:"America/New_York",
        startAt:"2026-12-03T10:00:00.000Z" });
    expect(response.status).toBe(201);
    expect(response.body.meetingUrl).toMatch(/^https:\/\/example\.com\/demo\//);
    expect(Object.keys(repository.getSnapshot().bookings)).toHaveLength(1);
    expect(repository.getSnapshot().outbox).toHaveLength(2);
  });

  test("same key replay is stable and changed payload conflicts", async () => {
    const headers = { "Idempotency-Key":"123e4567-e89b-42d3-a456-426614174001" };
    const body = { parentName:"Alex Example", parentEmail:"alex@example.com", parentTimezone:"America/New_York", startAt:"2026-12-03T10:00:00.000Z" };
    const first = await request(app).post("/api/v1/bookings").set(headers).send(body);
    const replay = await request(app).post("/api/v1/bookings").set(headers).send(body);
    const changed = await request(app).post("/api/v1/bookings").set(headers).send({ ...body, parentEmail:"other@example.com" });
    expect(first.status).toBe(201);
    expect(replay.status).toBe(200);
    expect(replay.body.bookingId).toBe(first.body.bookingId);
    expect(changed.status).toBe(409);
  });

  test("20 simultaneous distinct parents create exactly ten successes at one slot", async () => {
    const mentors = structuredClone(repository.getSnapshot().mentors);
    for (const mentor of mentors) {
      mentor.timezone = "Asia/Kolkata";
      mentor.windows = [{ weekday:1,start:"09:00",end:"23:30" },{ weekday:2,start:"09:00",end:"23:30" },{ weekday:3,start:"09:00",end:"23:30" },{ weekday:4,start:"09:00",end:"23:30" },{ weekday:5,start:"09:00",end:"23:30" },{ weekday:6,start:"09:00",end:"23:30" },{ weekday:7,start:"09:00",end:"23:30" }];
    }
    await repository.updateMentors(mentors);
    const requests = Array.from({ length:20 }, (_, i) => request(app).post("/api/v1/bookings")
      .set("Idempotency-Key", `123e4567-e89b-42d3-a456-${String(i).padStart(12,"0")}`)
      .send({ parentName:`Parent ${i}`, parentEmail:`parent${i}@example.com`, parentTimezone:"America/New_York",
        startAt:"2026-12-03T10:00:00.000Z" }));
    const responses = await Promise.all(requests);
    expect(responses.filter(r => r.status === 201)).toHaveLength(10);
    expect(responses.filter(r => r.status === 409)).toHaveLength(10);
    const bookings = Object.values(repository.getSnapshot().bookings);
    expect(bookings).toHaveLength(10);
    expect(repository.getSnapshot().outbox).toHaveLength(20);
  });

  test("availability and invalid input are explicit", async () => {
    const available = await request(app).get("/api/v1/availability").query({ date:"2026-12-03", timezone:"America/New_York" });
    expect(available.status).toBe(200);
    expect(Array.isArray(available.body.slots)).toBe(true);
    const invalid = await request(app).get("/api/v1/availability").query({ date:"2026-12-03", timezone:"Mars/Olympus" });
    expect(invalid.status).toBe(400);
  });
});
