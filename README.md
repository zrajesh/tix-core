# tix-core

An IRCTC-style railway ticketing backend built as event-driven Node.js microservices.

## Stack

- **Runtime:** Node.js (>= 24), Express 5, CommonJS
- **Database:** PostgreSQL 17 + Prisma 7. Each service owns its own database.
- **Cache / locks:** Redis 7
- **Messaging:** Apache Kafka 4 (KRaft) via `kafkajs`
- **Search:** Elasticsearch 8 (fuzzy search and autocomplete)
- **Infra:** Docker Compose

## Services

| Service | Port | Responsibility | Depends on |
|---|---|---|---|
| `api-gateway` | 4000 | Single entry point: routing, auth verification, rate limiting | Redis |
| `user-service` | 4001 | Signup with OTP, login, refresh-token rotation, Google auth | Postgres, Redis, Kafka |
| `search-service` | 4002 | Train and route search, autocomplete | Elasticsearch, Kafka |
| `admin-service` | 4003 | Trains, stations, schedules; publishes catalog events | Postgres, Kafka |
| `notification-service` | 4004 | Email/OTP notifications consumed from Kafka | Kafka |
| `booking-service` | 4005 | Booking orchestration (SAGA), idempotency, cancellations | Postgres, Redis, Kafka |
| `payment-service` | 4006 | Payments via pluggable gateway adapters | Postgres, Kafka |
| `inventory-service` | 4007 | Seat inventory (source of truth): lock, unlock and confirm seats | Postgres, Redis, Kafka |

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

### Local endpoints

| Tool | URL |
|---|---|
| Postgres | `localhost:5433` (set `POSTGRES_HOST_PORT` to change) |
| Redis | `localhost:6379` |
| Kafka (from host) | `localhost:9094` |
| Elasticsearch | http://localhost:9200 |
| Kafka UI | http://localhost:8080 |
| Kibana | http://localhost:5601 |
| pgAdmin | http://localhost:8081 |

## Keys you need

| Service | Keys | Where |
|---|---|---|
| user-service | Gmail OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`) | Google Cloud console |
| payment-service | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (test mode) | Razorpay dashboard |
| notification-service | `SENDGRID_API_KEY`, verified `MAIL_SEND` sender | SendGrid |
