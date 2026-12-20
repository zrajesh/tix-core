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
<service>/
  src/
    index.js        # entry point
    config/         # env, db, redis, kafka clients
    routes/         # HTTP route definitions
    controllers/    # request/response handling only
    services/       # business logic
    repositories/   # data access (DB services only)
    middlewares/
    kafka/          # producers / consumers
    utils/
  prisma/           # schema + migrations (DB services only)
  Dockerfile
  .env.example
shared/             # cross-service constants and utilities
scripts/            # dev scripts (DB init, seeding)
docs/               # design notes: HLD, LLD, API contracts, event schemas
```

Layers depend inward: `routes → controllers → services → repositories`.

## Getting started

```bash
# 1. Infra secrets
cp .env.example .env               # then edit the values

# 2. Start infrastructure
docker compose up -d               # Postgres, Redis, Kafka, Elasticsearch
docker compose --profile tools up -d   # optional: Kafka UI, Kibana, pgAdmin

# 3. Per-service env
cp user-service/.env.example user-service/.env   # repeat per service

# 4. Run a service
cd user-service && npm install && npm run dev
```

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

## Roadmap

- [ ] Redis connection (singleton)
- [ ] Signup with OTP
- [ ] Login and refresh-token rotation
- [ ] Google authentication
- [ ] Kafka: user-service → notification-service
- [ ] API gateway
- [ ] Admin catalog events → Kafka
- [ ] Index and search in Elasticsearch
- [ ] Inventory initialisation
- [ ] Booking: SAGA, idempotency, distributed locking
- [ ] Inventory: lock, unlock and confirm seats with row-level locks
- [ ] Payments: adapter pattern, multiple gateways
- [ ] Payment events with optimistic concurrency control
- [ ] Booking cancellation
