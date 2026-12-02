import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";
import crypto from "node:crypto";
import { JsonRepository } from "./repositories/json-repository.js";
import { AppError } from "./domain/errors.js";
import { isValidZone, formatLocal } from "./domain/time.js";

export type Dependencies = { repository: JsonRepository; corsOrigin: string };

const availabilitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timezone: z.string().refine(isValidZone, "Unsupported IANA timezone")
});
const bookingSchema = z.object({
  parentName: z.string().trim().min(2).max(100),
  parentEmail: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  parentTimezone: z.string().refine(isValidZone, "Unsupported IANA timezone"),
  startAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/)
}).strict();

export function createApp(deps: Dependencies) {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: deps.corsOrigin === "*" ? true : deps.corsOrigin.split(",").map(v => v.trim()), credentials: false }));
  app.use(express.json({ limit: "32kb" }));
  app.use((req, res, next) => {
    const requestId = String(req.headers["x-request-id"] || crypto.randomUUID());
    res.setHeader("x-request-id", requestId);
    (req as Request & { requestId: string }).requestId = requestId;
    next();
  });
  const requestCounts = new Map<string, { count: number; resetAt: number }>();
  app.use((req, res, next) => {
    const ip = req.ip || "unknown";
    const now = Date.now();
    const bucket = requestCounts.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      requestCounts.set(ip, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= 100) {
      res.status(429).json({ code:"RATE_LIMITED", message:"Too many requests", requestId:(req as Request & {requestId:string}).requestId });
      return;
    }
    bucket.count += 1;
    next();
  });

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/v1/availability", (req, res, next) => {
    try {
      const parsed = availabilitySchema.safeParse(req.query);
      if (!parsed.success) throw new AppError(400, "INVALID_INPUT", parsed.error.issues[0].message);
      res.json(deps.repository.availability(parsed.data.date, parsed.data.timezone));
    } catch (error) { next(error); }
  });
  app.post("/api/v1/bookings", (req, res, next) => {
    void (async () => {
      const key = req.header("Idempotency-Key");
      if (!key || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))
        throw new AppError(400, "INVALID_INPUT", "A valid UUID Idempotency-Key header is required");
      const parsed = bookingSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, "INVALID_INPUT", parsed.error.issues[0].message);
      const result = await deps.repository.book(parsed.data, key);
      const booking = result.booking!;
      res.status(result.status).json({
        bookingId: booking.id,
        mentorName: booking.mentorName,
        startAt: booking.startAt,
        endAt: booking.endAt,
        parentTimezone: booking.parentTimezone,
        localStart: formatLocal(booking.startAt, booking.parentTimezone),
        meetingUrl: booking.meetingUrl,
        notificationStatus: "queued"
      });
    })().catch(next);
  });

  app.use("/docs", swaggerUi.serve, swaggerUi.setup({
    openapi: "3.0.3",
    info: { title: "Codeyoung Trial Booking API", version: "1.0.0" },
    paths: {
      "/api/v1/availability": { get: { parameters: [{ name: "date", in: "query", required: true, schema: { type: "string" } }, { name: "timezone", in: "query", required: true, schema: { type: "string" } }], responses: { "200": { description: "Available slots" } } } },
      "/api/v1/bookings": { post: { responses: { "201": { description: "Booking created" }, "200": { description: "Idempotent replay" } } } }
    }
  }));

  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = (req as Request & { requestId: string }).requestId;
    if (error instanceof AppError) {
      res.status(error.status).json({ code: error.code, message: error.message, requestId, alternatives: error.alternatives });
      return;
    }
    res.status(503).json({ code: "TEMPORARY_FAILURE", message: "The request could not be completed", requestId });
  });
  return app;
}
