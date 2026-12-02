# Codeyoung — Trial Class Booking System
## GitHub Copilot instructions

Place this file at `.github/copilot-instructions.md` in the repository root. Open that repository in VS Code, start a GitHub Copilot chat with Agent mode, and send this kickoff prompt:

> Read .github/copilot-instructions.md and the assignment PDF if present. Inspect the repository and summarize the current state and implementation phases. Then implement the Codeyoung trial booking system using React, Node.js with Express, and local JSON persistence. Include commented DynamoDB reference code. Work through each phase, run the relevant checks, and report their actual outcomes.

For a new session, ask Copilot to inspect the working tree and existing test results before resuming the next unfinished phase. Review proposed terminal commands in VS Code when prompted. Keep actual Copilot chat transcripts for the assignment's submission requirement.

[VS Code custom instructions reference](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference)

Act as a senior full-stack engineer, product designer and QA automation engineer. Implement a complete, runnable application in the current repository, not merely a plan or code snippets. Read this entire file before editing. Work autonomously through the phases below, run commands and tests, fix defects, and report actual results. Do not claim success for anything not executed. Preserve existing user work. Never commit credentials or publish a repository without explicit authorization.

## 1. Assignment and scope

Source: Codeyoung Senior Full Stack Engineer Technical Assignment, pages 1–3. Build a React web app with Node.js APIs for parents to select a trial class, automatically assign an available mentor, and email both parties a dummy class link with their respective local date/time. Seed 10 mentors; expect approximately 20 interested parents per day; enforce at most two classes per mentor per day. Handle US/UK/India time zones, DST, simultaneous requests, exhausted capacity and alternative slots. Deliver a GitHub-ready repository, README.md and genuine full TRANSCRIPT.md.

Before implementation, research Codeyoung's public trial booking journey and comparable scheduling products (e.g. Calendly). Record actual URLs, access dates, observed patterns and resulting decisions in docs/RESEARCH.md. Do not invent observations or imply affiliation. If browsing is unavailable, record that limitation and distinguish assumptions from verified findings. Do not copy proprietary assets or submit real bookings.

### Explicit MVP decisions (assumptions, not assignment mandates)
- 30-minute classes, aligned to a 30-minute UTC grid; no buffer. Book from at least 30 minutes ahead through the next 14 parent-local calendar dates (today included). Revalidate at submission.
- Mentor capacity is counted by the mentor's local calendar date at class start, not UTC or parent date. All seed mentors use Asia/Kolkata. No class may cross mentor-local midnight in this MVP. Twenty classes is the theoretical maximum per mentor-local day, not a promise for every parent-local day or time slot.
- Seed configurable weekly mentor availability: five mentors 09:00–17:00 IST, five 16:00–23:30 IST, every day for demo purposes. These are illustrative schedules, not actual Codeyoung hours. Show that some US evening times may be unavailable. Support multiple windows per weekday in data model; windows do not cross midnight. No real mentor data.
- Parent supplies name, email, time zone and selected slot. No child data required. No authentication, payments, real video, rescheduling, cancellation, mentor portal or recurring lessons in MVP. Document these as future work, not broken features.
- No duplicate active booking for same normalized parent email and exact slot; different slots allowed. No artificial global daily parent cap. Dummy link uses https://example.com/demo/<opaque-id> and is explicitly labeled demo only.

## 2. Stack and repository

Use npm workspaces, supported Node LTS (pin Node 22 or another supported LTS), strict TypeScript, React/Vite, Tailwind and shadcn/ui where useful, Express.js (no NestJS), a local JSON file using Node.js fs/promises, Luxon, Zod, Pino, Nodemailer, Mailpit, OpenAPI/Swagger UI, Jest/Supertest, Vitest/React Testing Library, Playwright, k6 and GitHub Actions. Pin compatible versions and commit lockfile. No SQL database, Prisma, Redis, Kafka or microservices.

```text
apps/web/src/{components,features/booking,lib,tests}
apps/api/src/
  app.ts                 # createApp(dependencies), no listen side effect
  server.ts              # startup and graceful shutdown
  config/
  routes/
  controllers/
  services/{booking,availability,allocation,notifications}/
  repositories/{json,mentor,booking,outbox}/
  domain/{time,errors,types}/
  middleware/{validation,error-handler,request-id,rate-limit}/
  workers/
  scripts/{init-table,seed}.ts
packages/contracts/
tests/{e2e,load}/
docs/{ARCHITECTURE,RESEARCH,TEST_REPORT,ASSUMPTIONS}.md
.github/workflows/ci.yml
docker-compose.yml
.env.example
README.md
TRANSCRIPT.md
```

Architecture: Express router -> validation middleware -> controller -> application service -> local JSON repository. Use constructor/function injection and a composition root, not a DI framework. Keep controllers thin, allocation and time calculations pure, clock injectable. Central error middleware last; forward rejected promises (Express 5 or explicit async wrapper). Use Helmet, restricted CORS, JSON body limits, request IDs and Pino redaction. Separate worker lifecycle from HTTP app for tests. Use adapter interface for email, repository interfaces for domain persistence, strategy for allocation only where useful. Booking transaction writes reservation, capacity, booking, idempotency and outbox items atomically; worker sends SMTP outside transaction.

## 3. Customer experience

Build a polished, responsive, accessible booking page with original branding (e.g. Trial Class Scheduler, assessment demo). Desktop two-column layout: date/time selection and booking summary; mobile stacked layout. Use a restrained palette, readable typography, consistent spacing, keyboard-visible focus, clear primary CTA and meaningful loading states. Avoid unnecessary dashboard or login.

Flow: detect browser IANA zone using Intl.DateTimeFormat().resolvedOptions().timeZone; allow manual searchable selection (New York, Chicago, Denver, Los Angeles, London, Dublin, Kolkata and other supported zones). Default to browser zone, UTC fallback with visible label. Show calendar with next 14 local dates, disable past dates, show available times in selected zone, choose slot, enter parent details, review and confirm. Preserve form on recoverable errors. Show time zone near date and each slot; repeated fall-back times must have distinct offset labels. Never infer zone from country alone.

Confirmation: show reference, mentor display name, full parent-local date/time including offset/zone, duration, dummy link and notification status. Provide copy-link action. Do not expose mentor private email to parent. Show clear text that this is a demo. Optional calendar download only if core work is complete (UTC DTSTART/DTEND).

Empty state: “No mentors are available at this time. Please choose another slot.” Offer up to three actual available alternatives within the booking horizon, ordered by nearest upcoming start; show next available date if needed. If stale slot returns 409, refresh availability, preserve name/email, explain another parent booked it. No fake alternatives. Handle network error, invalid input, loading, duplicate submit and retry. Disable CTA during request but rely on server idempotency. Announce errors via accessible live region. Test mobile and desktop.

## 4. Time-zone and scheduling rules

Store instants as canonical fixed-width UTC ISO strings in the local JSON store, serialize ISO 8601 UTC with Z. Store canonical IANA zone separately. Use Luxon for conversions, never hard-code EST/PST/GMT offsets or parse locale-formatted strings. Validate supported IANA identifiers (allow UTC). Inject Clock. Compute parent-local date start and next calendar day start with zone-aware calendar arithmetic, not +24 hours. Generate UTC grid instants within [start,end); local day can be 23 or 25 hours. Convert each candidate to mentor zone and ensure whole interval lies in a configured working window and one mentor-local day. Use half-open intervals [start,end), adjacent slots allowed. Reject arbitrary local datetime strings at booking API; accept only explicit UTC instants on valid grid. No nonexistent spring-forward times; fall-back repeated times represented by distinct instants. Date changes when switching zones must be explicit: clear selected slot, reset date to current valid date, refetch.

Examples to verify with library, not hard-coded business rules:
- 2026-03-08T06:30Z = 01:30 EST; 07:30Z = 03:30 EDT; no 02:30 New York.
- 2026-11-01T05:30Z and 06:30Z both 01:30 New York with different offsets.
- 2026-03-29 London spring-forward; 2026-10-25 London/Dublin fall-back.
- 2026-12-02T18:30Z = Dec 3 00:00 IST; mentor quota uses Dec 3.
- 2026-12-02T16:00Z = 11:00 New York, 16:00 London, 21:30 Kolkata.

## 5. Local JSON persistence and concurrency

- Commit fictional seed data in `data/seed.json`. Include ten mentors (teachers) with stable IDs, names, example.com emails, active status, IANA zones across US/UK/India, schedule versions and weekly availability. Include two fictional parent profiles for demo input. Initialize bookings, reservations, daily quotas, parent-slot guards, idempotency records and outbox as empty collections so seeded records leave full capacity. Derive dates from the chosen test clock or the current date.
- Create the mutable database at `data/local-db.json` or `DATA_FILE` on first startup by copying the validated seed. Git-ignore the mutable database and temporary files. Reuse the saved state on restart. If the file is invalid, fail with a clear diagnostic and preserve it.
- Wire one shared JSON repository into Express and the outbox worker. Store maps as JSON objects or use validated arrays. Keep the same API and scheduling rules, including replay by idempotency key, parent-slot uniqueness, mentor-slot uniqueness and two bookings per mentor-local day.
- Serialize mutations with one in-process queue. Within that queue, re-read the current committed snapshot, check idempotency and eligibility, stage all booking-related updates plus both outbox records, then write the complete snapshot to a unique temporary file in the same directory and atomically rename it. Publish the new in-memory snapshot and return success only after the rename succeeds. On failure preserve the previous snapshot and clean up the temporary file. Ensure a rejected operation does not stall the queue. Availability reads use a committed snapshot. Route email claim/finalization through the same queue and release it before SMTP I/O.
- Run one Node.js process per data file. Use a separate JSON path for each independent instance or test. Document the single-writer constraint, full-file rewrite cost, and migration path for horizontal scaling.

### Commented DynamoDB implementation for interview discussion

Write actual TypeScript examples in `docs/dynamodb-reference.md` inside a fenced block with each code line prefixed by `//`. Include SDK v3 client setup, key builders, mentor and availability queries, the full booking transaction with conditions, conflict/idempotency handling, and outbox claim/update code. Include the expected table and GSI definitions. Include concrete code with imports, commands, inputs and error handling so the interviewer can follow how it would work. Keep SDK dependencies, AWS settings and emulator setup out of the running application and its CI. Label the example as reference-only and unexecuted.

The following is the data model and algorithm for the commented reference. Apply its business invariants to the JSON implementation using the serialized mutation described above.

| Item | PK | SK | Attributes / purpose |
|---|---|---|---|
| Mentor profile | MENTORS | MENTOR#id | name, email, timezone, active, weekly windows, version |
| Mentor daily quota | MENTOR#id | DAY#YYYY-MM-DD | bookedCount, entityType |
| Slot reservation | MENTOR#id | SLOT#canonicalUtc | bookingId, endAt |
| Booking | BOOKING#uuid | META | parent details, mentor snapshot, UTC times, local date, meeting URL |
| Parent duplicate guard | PARENT#sha256(normalizedEmail) | SLOT#canonicalUtc | bookingId |
| Idempotency | IDEMPOTENCY#uuid | META | requestHash, bookingId |
| Outbox | BOOKING#uuid | OUTBOX#PARENT or OUTBOX#MENTOR | status, attempts, nextAttemptAt, leaseUntil, claimToken, recipient, payload, GSI1PK/GSI1SK |

GSI1: GSI1PK = OUTBOX#shard (one shard for MVP, configurable for growth); GSI1SK = fixed-width UTC due timestamp + #bookingId#role. Pending items indexed by nextAttemptAt; processing items indexed by leaseUntil; remove index attributes when SENT or terminal FAILED. GSI is eventually consistent: use conditional base-table updates to claim. Query due items with upper bound including all suffixes at cutoff; paginate. Never use a GSI to enforce booking uniqueness or capacity. No TTL on booking, quota, slot guard or idempotency records in MVP; document retention and privacy trade-offs. Hashing email is pseudonymization, not anonymization.

Access patterns: Query PK=MENTORS (strongly consistent, paginate); for each relevant mentor/date use strongly consistent GetItem or BatchGetItem for quota and slot keys, retry UnprocessedKeys with bounded backoff; for availability use bounded Query on SLOT# UTC ranges and batch quota reads for mentor-local dates touching requested range. Avoid full table Scan in request path. Booking lookup and idempotency use direct strongly consistent GetItem. Keep canonical timestamps identical across all paths (including milliseconds). Fixed 30-minute UTC grid means unique mentor/start prevents overlap; server derives endAt, never trusts client duration. Variable durations would need atomic guards for every occupied grid cell or a redesigned interval reservation mechanism.

### Atomic booking algorithm

1. Validate syntax, normalize payload and hash canonical fields; strongly read idempotency item first. Same hash returns original booking (even after slot passes); different hash returns 409 IDEMPOTENCY_CONFLICT. Validate lead time/horizon only for new bookings.
2. Read mentor profiles, quota and slot reservations. Filter active mentors whose full interval is inside schedule and one mentor-local day; sort by lowest count then stable ID. Snapshot is advisory.
3. For each candidate, use one TransactWriteCommand with eight distinct items:
   - ConditionCheck mentor profile active and version matches snapshot (schedule changes must increment version).
   - Update daily quota with `SET bookedCount = if_not_exists(bookedCount, :zero) + :one` and `attribute_not_exists(bookedCount) OR bookedCount < :two`.
   - Put slot guard with `attribute_not_exists(PK)`.
   - Put parent/slot guard with `attribute_not_exists(PK)`.
   - Put booking with `attribute_not_exists(PK)`.
   - Put idempotency record with `attribute_not_exists(PK)`.
   - Put two independent outbox items with `attribute_not_exists(PK)`.
   (Eight actions total: one check, one update, six puts.) No duplicate item targets in a transaction. No email/network side effects inside booking commit. All booking writers must use this protocol.
4. On transaction cancellation, strongly re-read idempotency and parent guard before deciding outcome. Replay same request if committed; reject changed hash or duplicate parent/slot. Re-evaluate candidate on quota/slot/version conflict and try another eligible mentor. Retry transient transaction conflicts/throttling with bounded exponential backoff and jitter, refresh candidates after contention. Do not treat infrastructure failures as no availability. Return 503 if retry budget exhausted while availability remains uncertain; return 409 SLOT_UNAVAILABLE only when refreshed eligible set is exhausted. Use stable ClientRequestToken for identical transaction retries within SDK token window; new token for changed transaction parameters. Persistent idempotency item is authoritative beyond token window. After ambiguous timeout, check idempotency and safely retry; never create duplicate booking.
5. Return confirmation only after commit. Compute actual alternatives outside transaction. Failed transaction leaves no partial quota increment, booking or outbox. No in-memory or Redis lock needed. Least-loaded selection is best effort under contention, not strict global fairness.

Availability uses same eligibility rules but does not reserve anything. Revalidate at booking time through conditional transaction. Document strong vs eventual consistency, transaction cost, hot keys and scaling: mentor/day keys distribute writes; mentor catalog partition and outbox GSI may need sharding at scale; precompute availability projections and cache advisory reads only; use SQS/SES or DynamoDB Streams for future notifications with durable retry/reconciliation. Keep one authoritative write region per mentor; do not assume ordinary eventually consistent global tables preserve cross-region transaction invariants.

## 6. API contract

Prefix /api/v1. Swagger documents Zod request schemas, errors and examples. Use strict Zod validation middleware (reject unknown fields), centralized Express error middleware, request ID, configurable CORS, body size limits and reasonable rate limiting (test config must not mask concurrency behavior). No secrets or parent PII in logs. Public API returns only needed fields.

- GET /health: liveness; optional readiness checks DB.
- GET /availability?date=YYYY-MM-DD&timezone=America/New_York: return date, timezone, slots [{startAt,endAt,localLabel}], alternatives if empty. Validate date/horizon. Do not expose mentor identities or counts unnecessarily.
- POST /bookings: Idempotency-Key UUID header; body {parentName,parentEmail,parentTimezone,startAt}. Return 201 with bookingId, mentorName, startAt,endAt,parentTimezone,localStart,meetingUrl,notificationStatus; identical replay 200. Frontend generates key per booking intent, retains it for network retry and changes key when payload changes. Validate name length, email, zone, date; normalize email trim/lowercase as documented demo policy.
- Error envelope {code,message,requestId,alternatives?}. 400 invalid input; 409 SLOT_UNAVAILABLE, DUPLICATE_BOOKING or IDEMPOTENCY_CONFLICT; 429 rate limit; 503 temporary failure. Never leak stack traces. No unauthenticated booking listing or PII lookup endpoint.

## 7. Email delivery

Use SMTP with Mailpit locally (web UI 8025, SMTP 1025). Send separate parent and mentor messages with same dummy URL and booking reference, but respective local full date/time, offset and IANA zone. Escape user-controlled HTML, provide plain text. Outbox worker reads due records from the JSON snapshot. Claim each inside the serialized write queue after rechecking its status: pending and due OR processing with expired lease; atomically set PROCESSING, unique claimToken, leaseUntil and increment attempts. Finalize or retry only if claimToken still matches; clear lease and claim token on completion or retry. Bound SMTP timeout below lease duration, recover expired leases, enforce max attempts including crashed claims, send outside transaction, mark sent or retry with capped exponential backoff (e.g. 1, 2, 4, 8 minutes; max 5 attempts). Recover expired leases; do not roll back booking on SMTP failure. At-least-once email semantics: duplicate delivery possible after crash between SMTP and DB update; use stable Message-ID and document limitation. No claim of exactly-once SMTP. Worker can run in API process for demo, with clean shutdown. Test recipient-specific content and failure/retry. Do not send to real addresses in tests. Confirmation says emails queued, not delivered unless verified.

## 8. Mandatory testing — implement AND execute

Use deterministic clock, isolated uniquely named test table on explicit local endpoint, reproducible fixtures and no external paid service. Test setup must never truncate production/dev database; require explicit local endpoint and test table prefix and guard destructive operations. Tests should assert outcomes and persisted invariants, not merely HTTP status. Do not skip failing tests, weaken assertions, or mock the core allocation in integration tests. Report commands, actual counts, coverage and failures in docs/TEST_REPORT.md.

| ID | Level | Required scenario / expected result |
|---|---|---|
| U01 | Unit | IANA validation, invalid zones, UTC round trip, US zones including Arizona and India |
| U02 | Unit | New York spring gap and fall repeated hour, correct 23/25-hour day boundaries |
| U03 | Unit | London and Dublin spring/fall, US/UK different transition weeks |
| U04 | Unit | Mentor-local midnight date rollover, capacity date not parent or UTC date |
| U05 | Unit | Schedule start/end boundaries, inactive mentor, outside hours, midnight crossing |
| U06 | Unit | 0/1/2 bookings, third rejected, least-loaded stable tie-break |
| U07 | Unit | Half-open overlap and adjacent slots; invalid grid, past, lead time, horizon |
| U08 | Unit | Alternatives sorted, unique, available and within horizon |
| U09 | Unit | Email formatting for both recipients, HTML escaping, retry/backoff |
| U10 | Unit | Zod validation, normalized email, canonical idempotency hash |
| I01 | Integration | Fresh table initialization and seed produce exactly 10 mentors; repeat seed safe |
| I02 | Integration | Successful booking creates exactly one booking, two outbox records and valid link |
| I03 | Integration | Same key replay same booking; changed payload conflicts; replay after slot becomes past |
| I04 | Integration | Duplicate parent/slot with different key rejected |
| I05 | Integration | 20 simultaneous distinct parents, same slot, 10 eligible mentors fixture: exactly 10 successes, 10 conflicts; no double booking |
| I06 | Integration | 30 concurrent requests across three slots on same mentor-local day, 10 fully available mentors fixture: exactly 20 successes, no mentor exceeds 2 |
| I07 | Integration | Concurrent identical key requests create one booking and two outbox items |
| I08 | Integration | Concurrent different slots with one mentor already at one booking: only one additional booking succeeds |
| I09 | Integration | All mentors exhausted, 409 and genuine alternatives or empty list |
| I10 | Integration | Local date rollover permits new day quota; stale availability cannot bypass capacity |
| I11 | Integration | Injected JSON write or rename failure leaves quota, slot guard, parent guard, booking, idempotency and outbox unchanged |
| I12 | Integration | Real Mailpit SMTP receives two emails with same link and distinct correct local times |
| I13 | Integration | SMTP failure leaves booking intact; retry succeeds; two workers cannot claim same live lease |
| I14 | Integration | Invalid request, unknown fields, bad date/zone/email, rate limit, safe error response |
| I15 | Integration | Two independent API instances compete for last quota and same slot; verify all item invariants |
| I16 | Integration | Simulated lost response after committed JSON write; retry returns original booking |
| I17 | Integration | Stale mentor schedule triggers revalidation against the latest committed JSON snapshot |
| I18 | Integration | Expired outbox lease reclaimed; old claim token cannot finalize new claim |
| U11 | Unit | Retry classification, bounded backoff, canonical keys, unprocessed batch keys and pagination |
| F01 | Frontend | Browser zone detection, manual override, date and slot rendering |
| F02 | Frontend | Required fields, invalid email, loading/disabled CTA, double-click protection |
| F03 | Frontend | 409 refresh, preserved input, alternative selection, network retry retains key |
| F04 | Frontend | DST repeated labels distinguish offsets; zone change clears slot |
| E01 | Playwright | Full parent booking on desktop; verify confirmation and persisted booking |
| E02 | Playwright | Mobile viewport complete booking; no horizontal overflow |
| E03 | Playwright | New York and London browser contexts, local times match server instants |
| E04 | Playwright | Empty state and alternative slot booking; stale slot recovery using two browser contexts |
| E05 | Playwright | Keyboard-only flow, accessible names, focus and error announcement; axe checks |
| E06 | Playwright | Actual Mailpit messages for completed browser journey; validate both local dates and link |
| E07 | Playwright | Network failure/retry and repeated submit do not create duplicate bookings |
| P01 | k6 | Local availability smoke load and booking burst; measure p95, unexpected errors and capacity invariants |

Use seeded special fixtures for DST tests because ordinary working hours may not cover transition instants. Freeze time for historical DST examples; do not depend on today's date. Test real file persistence with a temporary JSON path per suite, concurrent requests against one Express instance, and a fresh app instance after shutdown to verify restart persistence. Verify fixture initialization, prior-state preservation on write failure, and outbox recovery. Run Playwright Chromium at minimum; Firefox/WebKit if installed and feasible, report actual browser coverage. Use screenshots/traces on failure and inspect desktop/mobile screenshots for visual defects. Include automated accessibility scan; do not claim full WCAG compliance solely from axe.

Coverage target: backend domain services at least 90% line and 85% branch; overall backend/frontend at least 80% line where practical; configure meaningful thresholds and report actual results. Critical business invariants must be tested regardless of aggregate coverage. k6 local targets (not production SLA): availability p95 <500ms and booking p95 <1500ms under 20 concurrent users; expected 409 capacity responses are not unexpected errors. Validate persisted JSON booking, quota, idempotency and outbox invariants after load. Report hardware/config and observed numbers, not invented benchmarks.

## 9. Execution and CI

Provide root scripts for dev, build, lint, typecheck, test:unit, test:integration, test:frontend, test:e2e, test:coverage, test:load and test:all. First launch initializes the JSON store from the committed fixtures. Document DATA_FILE, SMTP_HOST, SMTP_PORT, PORT and CORS_ORIGIN in .env.example. Use Docker Compose for Mailpit only if desired. Run CI with temporary JSON files, test SMTP and Playwright browser dependencies. Document clean-clone setup, seeded data, data file location, Mailpit and test commands. Report actual test results and any checks that could not run.

## 10. Implementation phases and time budget

Day 1: research and assumptions; scaffold; JSON initialization and fixtures; time-zone utilities; serialized booking commit; availability and booking APIs; unit and integration tests; email outbox. Day 2: frontend and responsive polish; functional/E2E tests; concurrency and load verification; documentation; clean-clone check. Prioritize correctness and usable end-to-end flow over optional enhancements. After each phase run relevant checks and fix issues before proceeding. Do not stop after scaffolding. If time limited, finish mandatory requirements before optional work.

## 11. Documentation and submission

README: product overview, screenshots from actual running app, setup/configuration, run/test commands, API examples, architecture diagram (Mermaid), item schema and access patterns, timezone/DST decisions, concurrency strategy and trade-offs, email behavior, research summary, limitations. docs/ARCHITECTURE.md includes sequence diagram for successful booking and stale slot, JSON schema, serialized commit sequence and file-store limits, plus a link to the commented DynamoDB migration reference. docs/ASSUMPTIONS.md distinguishes assignment requirements from chosen policies. docs/TEST_REPORT.md maps every test ID to actual test file and outcome, includes date, environment, counts, coverage, load metrics, known defects and unexecuted checks. Include no fabricated screenshots or results.

TRANSCRIPT.md is mandatory: preserve full actual prompts and assistant responses from every AI-assisted session, including this initial specification and the conversation that produced it where available. Use the actual client export mechanism if supported; otherwise ask the user to export/copy complete session logs. Do not invent dialogue, substitute a summary, or pretend you can access unavailable history. If full transcript cannot be obtained automatically, create a clearly marked incomplete placeholder with instructions, and flag it as a submission blocker. Keep secrets out of prompts; disclose any necessary secret redactions. Do not include hidden reasoning or private system instructions. User must review transcript before publishing.

GitHub: prepare .gitignore, lockfile, clean git status and suggested commits. Do not push or create a public repo without authorization. Provide commands for user to initialize/push if needed; only report a real GitHub URL after successful authorized publication.

## 12. Definition of done and final Copilot report

All mandatory features work end-to-end; ten seeded mentors; no mentor double-booking or third daily class even under concurrency; correct DST and local time display; two recipient-specific emails observable in Mailpit; customer-friendly unavailable state; responsive UI; validated APIs; passing executed tests; clean build and reproducible setup. Review security, dependency risks, and code quality. Report any outstanding issues honestly.

Final response must include implemented features, architecture decisions, actual commands run and test outcomes, coverage and performance results if measured, screenshots/paths, startup instructions, known limitations, transcript status and GitHub readiness. Distinguish implemented, verified, failed and not run. Do not declare assessment ready if a mandatory requirement is missing.

On the kickoff request, inspect the repository, create a concise plan, then implement and verify the entire application. For later requests, use the same project requirements and follow the scope of the current Copilot chat request.
