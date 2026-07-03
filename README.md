# Blendify Backend API

Node.js + Fastify backend for the Blendify social super-app.

## Tech Stack

| Concern | Technology |
|---|---|
| Runtime | Node.js 20 LTS |
| Language | TypeScript (strict) |
| Framework | Fastify 4.x |
| ORM | Prisma 5.x |
| Database | PostgreSQL 15 |
| Cache / PubSub | Redis 7 (ioredis) |
| Realtime | Socket.io 4.x + Redis adapter |
| Auth | Firebase Admin SDK + RS256 JWT |
| File Storage | AWS S3 + CloudFront |
| Push | Firebase Cloud Messaging |
| Search | Elasticsearch 8.x |
| Job Queue | BullMQ |
| Validation | Zod |
| Testing | Vitest + Supertest |

---

## Prerequisites

- Node.js 20+
- Docker + Docker Compose
- A Firebase project (for phone OTP)
- AWS account (for S3/CloudFront)

---

## Local Development Setup

### 1. Clone and install

```bash
cd backend
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in all values. Required fields:

- `JWT_ACCESS_PRIVATE_KEY` / `JWT_ACCESS_PUBLIC_KEY` — generate RS256 key pair:
  ```bash
  openssl genrsa -out private.pem 2048
  openssl rsa -in private.pem -pubout -out public.pem
  ```
  Paste the contents into `.env` with `\n` escaping the newlines.

- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` — from Firebase Console → Project Settings → Service Accounts → Generate new private key.

- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET` — from AWS IAM.

### 3. Start infrastructure

```bash
docker-compose up -d postgres redis elasticsearch
```

Wait for services to be healthy:
```bash
docker-compose ps
```

### 4. Run database migrations

```bash
npm run db:migrate
```

### 5. Seed development data

```bash
npm run db:seed
```

This creates 4 test users:
- Alice: `+15550001111` / `@alice_dev`
- Bob: `+15550002222` / `@bob_dev`
- Charlie: `+15550003333` / `@charlie_dev` (private account)
- Admin: `+15550009999` / `@blendify_admin`

### 6. Start the dev server

```bash
npm run dev
```

Server starts at `http://localhost:3000`

API docs available at `http://localhost:3000/documentation`

---

## Running with Docker Compose (full stack)

```bash
docker-compose up --build
```

This starts PostgreSQL, Redis, Elasticsearch, and the backend server with hot reload.

---

## Available Scripts

```bash
npm run dev          # Start dev server with hot reload (tsx watch)
npm run build        # Compile TypeScript to dist/
npm run start        # Start compiled production server
npm run db:migrate   # Run Prisma migrations (dev)
npm run db:generate  # Regenerate Prisma client after schema changes
npm run db:seed      # Seed development data
npm run db:studio    # Open Prisma Studio (DB GUI)
npm test             # Run all tests once
npm run test:watch   # Run tests in watch mode
npm run test:coverage # Run tests with coverage report
npm run lint         # Run ESLint
npm run typecheck    # TypeScript type check (no emit)
```

---

## API Overview

Base URL: `http://localhost:3000/v1`

### Auth Endpoints
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/auth/send-otp` | No | Validate phone format |
| POST | `/auth/verify-otp` | No | Verify Firebase ID token, get JWT pair |
| POST | `/auth/refresh` | No | Rotate refresh token |
| POST | `/auth/logout` | Yes | Revoke tokens |
| DELETE | `/auth/account` | Yes | Delete account (GDPR) |

### Users Endpoints
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/users/me` | Yes | Own profile |
| PUT | `/users/me` | Yes | Update profile |
| GET | `/users/:id` | Yes | Public profile |
| GET | `/users/:id/followers` | Yes | Paginated followers |
| GET | `/users/:id/following` | Yes | Paginated following |
| POST | `/users/:id/follow` | Yes | Follow user |
| DELETE | `/users/:id/follow` | Yes | Unfollow user |
| GET | `/users/:id/follow-status` | Yes | Check follow status |
| GET | `/users/follow-requests` | Yes | Pending follow requests |
| POST | `/users/follow-requests/:id/accept` | Yes | Accept follow request |
| DELETE | `/users/follow-requests/:id` | Yes | Decline follow request |
| POST | `/users/:id/block` | Yes | Block user |
| DELETE | `/users/:id/block` | Yes | Unblock user |
| GET | `/users/blocked` | Yes | Blocked users list |
| POST | `/users/close-friends/:id` | Yes | Add close friend |
| DELETE | `/users/close-friends/:id` | Yes | Remove close friend |
| GET | `/users/close-friends` | Yes | Close friends list |
| POST | `/users/contacts/suggest` | Yes | Contact discovery by phone hash |

### Response Format

All responses follow this envelope:

```json
// Success
{
  "success": true,
  "data": {},
  "meta": { "nextCursor": "...", "hasMore": true }
}

// Error
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "User not found",
    "details": {}
  }
}
```

---

## Authentication Flow

1. Flutter client sends phone number via Firebase phone auth SDK
2. Firebase sends OTP to user's phone
3. User enters OTP in app — Firebase SDK verifies and returns an **ID token**
4. Flutter calls `POST /v1/auth/verify-otp` with `{ idToken, phone }`
5. Backend verifies ID token with Firebase Admin SDK
6. Backend issues RS256 JWT access token (15m) + opaque refresh token (30d)
7. All subsequent requests include `Authorization: Bearer <access_token>`
8. When access token expires, call `POST /v1/auth/refresh` with refresh token

---

## Project Structure

```
src/
├── app.ts              # Fastify factory
├── server.ts           # Entry point
├── config/             # External service clients
├── modules/            # Feature modules (auth, users, posts...)
│   └── <module>/
│       ├── *.routes.ts     # Route registration
│       ├── *.controller.ts # Request handlers
│       ├── *.service.ts    # Business logic
│       ├── *.schema.ts     # Zod validation schemas
│       └── *.test.ts       # Unit tests
├── websocket/          # Socket.io server + handlers
├── workers/            # BullMQ job workers
├── middleware/         # Fastify hooks & error handler
├── plugins/            # Fastify plugin wrappers
├── utils/              # Shared utilities
└── types/              # TypeScript type declarations
```

---

## Sprint Progress

- [x] **Sprint B1** — Scaffold, auth, users (complete)
- [ ] **Sprint B2** — Messaging, WebSocket, presence, media
- [ ] **Sprint B3** — Stories, snaps, streaks
- [ ] **Sprint B4** — Posts, feed, search, notifications
