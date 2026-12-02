import nodemailer from "nodemailer";
import pino from "pino";
import path from "node:path";
import { JsonRepository } from "./repositories/json-repository.js";
import { createApp } from "./app.js";
import { OutboxWorker } from "./services/notifications/outbox-worker.js";

const logger = pino();
const rootPrefix = process.cwd().endsWith("/apps/api") ? path.resolve(process.cwd(), "../..") : process.cwd();
const dataFile = process.env.DATA_FILE ? path.resolve(process.cwd(), process.env.DATA_FILE) : path.join(rootPrefix, "data/local-db.json");
const seedFile = process.env.SEED_FILE ? path.resolve(process.cwd(), process.env.SEED_FILE) : path.join(rootPrefix, "data/seed.json");
const repository = new JsonRepository(dataFile, seedFile);
await repository.initialize();

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "127.0.0.1",
  port: Number(process.env.SMTP_PORT || 1025),
  secure: false
});
const worker = new OutboxWorker(repository, transport, Number(process.env.WORKER_INTERVAL_MS || 1000));
worker.start();
const app = createApp({ repository, corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173" });
const port = Number(process.env.PORT || 3001);
const server = app.listen(port, () => logger.info({ port }, "API listening"));

const shutdown = () => {
  worker.stop();
  server.close(() => process.exit(0));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
