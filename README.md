# Codeyoung Trial Class Scheduler

A runnable React and Express assessment demo for selecting and booking a 30-minute fictional trial class. The app uses a local JSON file, Luxon timezone rules, a serialized writer, and a durable-style email outbox with Mailpit.

## Quick start

```bash
nvm use
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173. API: http://localhost:3001; Swagger: http://localhost:3001/docs.

For Mailpit:

```bash
docker compose up -d mailpit
```

Open http://localhost:8025.

## Commands

```bash
npm run build
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:frontend
npm run test:e2e
npm run test:coverage
npm run test:load
npm run test:all
npm run seed
```

## API example

```bash
curl "http://localhost:3001/api/v1/availability?date=2026-12-03&timezone=America/New_York"
curl -X POST http://localhost:3001/api/v1/bookings \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: 123e4567-e89b-42d3-a456-426614174000" \
  -d '{"parentName":"Alex Example","parentEmail":"alex@example.com","parentTimezone":"America/New_York","startAt":"2026-12-03T10:00:00.000Z"}'
```

## Architecture

Express routes validate Zod input, call the application repository, and return no mentor private emails. Mutations re-read `DATA_FILE`, stage booking invariants and outbox items, write a unique temporary file, and atomically rename it. Availability reads are snapshots. The worker claims outbox rows through the same queue and sends SMTP outside it.

```mermaid
flowchart LR
  React --> Express --> Repository --> JSON[(local-db.json)]
  Worker --> Repository
  Worker --> Mailpit
```

See [architecture](docs/ARCHITECTURE.md), [research](docs/RESEARCH.md), [assumptions](docs/ASSUMPTIONS.md), [test report](docs/TEST_REPORT.md), and [DynamoDB reference](docs/dynamodb-reference.md).

## Actual browser screenshots

- ![Desktop booking page](docs/screenshots-desktop.png)
- ![Mobile booking page](docs/screenshots-mobile.png)
