# tix-core

An IRCTC-style railway ticketing platform built as event-driven Node.js microservices: search trains, pick seats, book, pay and cancel, with a React client on top.

The hard part of ticketing is many people grabbing the same seat at the same moment. tix-core handles that with atomic Redis seat locks, an orchestrated booking saga that rolls back on failure, idempotent booking requests and Kafka events that keep every service in sync.

## Highlights

- **8 services, one gateway.** Every client call enters through `api-gateway`, which verifies the JWT, adds the user context and forwards to the right service.
- **No double booking.** Seats are locked all-or-nothing with a Redis Lua script (`SET NX EX`, sorted keys to avoid deadlocks). Locks expire after 10 minutes if payment never arrives.
- **Booking saga.** `booking-service` orchestrates lock seats → create payment order → verify payment → confirm seats. Any failed step runs compensation: seats are released and the booking is marked `FAILED`.
- **Idempotent writes.** Each booking carries an idempotency key, so a retried request returns the original booking instead of creating a second one.
- **Event-driven sync.** Admin changes (stations, trains, routes, schedules) are published to Kafka; search re-indexes Elasticsearch and inventory creates seats. Failed messages go to a dead-letter topic.
- **Pluggable payments.** `payment-service` uses a gateway adapter (Razorpay today). A `mock` adapter lets the whole flow run locally without any payment keys.
- **Resilience.** Redis sliding-window rate limiting per IP and per user, and circuit breakers around every downstream service.
- **Auth.** Email OTP signup, login, refresh-token rotation, password reset and Google sign-in. Tokens live in httpOnly cookies; admin routes check the user's role.
- **Database per service.** PostgreSQL with Prisma 7; each service owns its own database and migrations.

## Architecture

```mermaid
flowchart LR
    FE[React client :3000] --> GW[api-gateway :4000]
    GW --> US[user-service :4001]
    GW --> SS[search-service :4002]
    GW --> AS[admin-service :4003]
    GW --> BS[booking-service :4005]
    GW --> IS[inventory-service :4007]
    GW --> PS[payment-service :4006]
    BS -->|lock / confirm seats| IS
    BS -->|create / verify order| PS
    AS -- admin.events --> K[(Kafka)]
    BS -- booking.events --> K
    PS -- payment.events --> K
    K --> SS
    K --> IS
    K --> BS
    K --> NS[notification-service :4004]
    SS --- ES[(Elasticsearch)]
    US & AS & BS & PS & IS --- PG[(PostgreSQL)]
    GW & US & BS & IS --- R[(Redis)]
```

### Booking flow

1. The user picks seats; `booking-service` locks them in Redis and in `inventory-service`.
2. `payment-service` creates a payment order; the booking is `PAYMENT_PENDING`.
3. The client pays and sends the signed payment back; the signature is verified server-side.
4. A `payment.events` message confirms the booking (`CONFIRMED`) and books the seats.
5. If payment fails or the lock expires, the saga releases the seats and marks the booking `FAILED`. Cancelling a confirmed booking frees the seats and starts a refund.

## Services

| Service | Port | Responsibility | Depends on |
|---|---|---|---|
| `api-gateway` | 4000 | Single entry point: routing, auth verification, rate limiting, circuit breakers | Redis |
| `user-service` | 4001 | Signup with OTP, login, refresh-token rotation, password reset, Google auth | Postgres, Redis, Kafka |
| `search-service` | 4002 | Train search between stations, station autocomplete | Elasticsearch, Kafka |
| `admin-service` | 4003 | Stations, trains, routes, schedules; publishes catalog events | Postgres, Kafka |
| `notification-service` | 4004 | Booking emails consumed from Kafka | Kafka |
| `booking-service` | 4005 | Booking saga, idempotency, expiry, cancellation | Postgres, Redis, Kafka |
| `payment-service` | 4006 | Payment orders, signature verification, webhooks, refunds | Postgres, Kafka |
| `inventory-service` | 4007 | Seat inventory (source of truth): lock, unlock, confirm, availability | Postgres, Redis, Kafka |

## Stack

- **Backend:** Node.js, Express 5, Prisma 7, kafkajs, ioredis
- **Data:** PostgreSQL 17, Redis 7, Apache Kafka 4 (KRaft), Elasticsearch 8
- **Frontend:** React, Vite, Tailwind, Zustand
- **Infra:** Docker Compose

## Layout

```
api-gateway/          # routing, JWT auth, rate limiting, circuit breakers
user-service/  admin-service/  inventory-service/  booking-service/
payment-service/  search-service/  notification-service/
  src/
    index.js          # entry point
    config/           # env, logger, prisma, redis, kafka clients
    routes/  controllers/  services/  middlewares/  utils/
    kafka/            # producers / consumers
  prisma/             # schema + migrations (DB services only)
  Dockerfile
  .env.example
frontend/             # React + Vite + Tailwind client (port 3000)
shared/               # Kafka topics, DLQ handler, shared errors
scripts/              # DB init, inventory backfill
```

## Getting started

```bash
# 1. Root env (compose secrets + shared INTERNAL_SERVICE_KEY)
cp .env.example .env                       # then edit the values

# 2. Per-service env
cp user-service/.env.example user-service/.env   # repeat for every service + frontend

# 3. Start everything (infra + all 8 services)
docker compose up -d --build
docker compose --profile tools up -d       # optional: Kafka UI, Kibana, pgAdmin

# 4. Frontend
cd frontend && npm install && npm run dev  # http://localhost:3000
```

Services run inside Docker on the compose network (Kafka at `kafka:9092`).
All client traffic goes through the gateway: `http://localhost:4000/api/...`

### Payments without keys

Set `PAYMENT_GATEWAY=mock` in the root `.env` and recreate `payment-service`. Orders, signature checks and refunds then run locally with no external calls and no money moved, and the frontend completes checkout without the Razorpay popup. Use `razorpay` (the default) with real test keys to go through Razorpay.

### Local endpoints

| Tool | URL |
|---|---|
| API gateway | http://localhost:4000/api |
| Frontend | http://localhost:3000 |
| Postgres | `localhost:5433` (set `POSTGRES_HOST_PORT` to change) |
| Redis | `localhost:6379` |
| Kafka (from host) | `localhost:9094` |
| Elasticsearch | http://localhost:9200 |
| Kafka UI | http://localhost:8080 |
| Kibana | http://localhost:5601 |
| pgAdmin | http://localhost:8081 |

## Keys you need

| Service | Keys | Where | Required? |
|---|---|---|---|
| user-service | Gmail OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`) | Google Cloud console | Yes: OTP and password-reset emails |
| payment-service | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (test mode) | Razorpay dashboard | No, with `PAYMENT_GATEWAY=mock` |
| notification-service | `SENDGRID_API_KEY`, verified `MAIL_SEND` sender | SendGrid | No: only booking emails are skipped |
