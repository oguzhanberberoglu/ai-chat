# End-to-End Testing Guide

This guide walks you through testing every requirement of the case study.

---

## Step 0: Prerequisites

```bash
# Make sure you're in the project directory
cd ai-chat-backend

# Make sure Docker is running
docker --version

# Make sure you have a valid OPENAI_API_KEY in .env
# Open .env and replace sk-your-openai-api-key with your real key
```

> **IMPORTANT**: You need a valid OpenAI API key for the completion endpoint (Step 6 & 7).
> All other tests work without it.

---

## Step 1: Start PostgreSQL

```bash
docker compose up -d postgres
```

Wait a few seconds, then verify:

```bash
docker compose ps
# Should show postgres as "running" with health: healthy
```

---

## Step 2: Run Migrations & Seed

```bash
# Run Prisma migrations
npx prisma migrate dev --name init

# Seed the database with test data
npm run db:seed
```

The seed script will output **JWT tokens** for 3 test users. **Copy them!** You'll need them.

Example output:
```
--- Test JWT Tokens ---

ENTERPRISE (enterprise@example.com):
  User ID: <uuid>
  Token: eyJhbGciOiJIUzI1NiIs...

STARTUP (startup@example.com):
  User ID: <uuid>
  Token: eyJhbGciOiJIUzI1NiIs...

INDIVIDUAL (individual@example.com):
  User ID: <uuid>
  Token: eyJhbGciOiJIUzI1NiIs...
```

Save these as environment variables for easy testing:

```bash
export TOKEN="<paste-any-token-here>"
export USER_ID="<paste-matching-user-id>"
```

---

## Step 3: Start the Server

```bash
npm run dev
```

You should see:
```
Server started on 0.0.0.0:3000
Feature flags loaded { STREAMING_ENABLED: true, PAGINATION_LIMIT: 20, ... }
Database connected
```

**Open a NEW terminal** for the curl commands below.

---

## Step 4: Test Health Check

```bash
curl -s http://localhost:3000/health | jq
```

**Expected**: Status 200 with `"status": "healthy"`, `"database": "connected"`.

---

## Step 5: Test Middleware Chain (Exact Order)

### 5.1 — Middleware 1: Firebase App Check (missing header → 401)

```bash
curl -s -w "\nHTTP Status: %{http_code}\n" http://localhost:3000/api/chats
```

**Expected**: `401` — `"Missing Firebase App Check token"`

### 5.2 — Middleware 1: Firebase App Check (invalid token → 401)

```bash
curl -s -w "\nHTTP Status: %{http_code}\n" \
  -H "x-firebase-appcheck: invalid" \
  http://localhost:3000/api/chats
```

**Expected**: `401` — `"Invalid Firebase App Check token"`

### 5.3 — Middleware 2: Authentication (missing auth → 401)

```bash
curl -s -w "\nHTTP Status: %{http_code}\n" \
  -H "x-firebase-appcheck: valid-token" \
  http://localhost:3000/api/chats
```

**Expected**: `401` — `"Missing or invalid Authorization header"`

### 5.4 — Middleware 2: Authentication (bad JWT → 401)

```bash
curl -s -w "\nHTTP Status: %{http_code}\n" \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer bad-token" \
  http://localhost:3000/api/chats
```

**Expected**: `401` — `"Invalid or expired token"`

### 5.5 — Middleware 3: Client Type Detection

```bash
# With x-client-type: mobile
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-client-type: mobile" | jq
```

**Expected**: `200` — Works normally. Check server logs: should show `clientType: "mobile"`.

### 5.6 — Middleware 4: Request Validation (invalid params → 422)

```bash
curl -s -w "\nHTTP Status: %{http_code}\n" \
  http://localhost:3000/api/chats/not-a-uuid/history \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN"
```

**Expected**: `422` — `"Validation failed"` with details about invalid UUID.

### 5.7 — Middleware 5: Error Handling (consistent format)

All errors above should have this format:
```json
{
  "success": false,
  "error": {
    "message": "...",
    "statusCode": 401
  },
  "timestamp": "2026-..."
}
```

### 5.8 — Middleware 6: Logging

Check server terminal — every request should log:
- `Incoming request` with method, path, clientType, userId
- `Request completed` with statusCode and duration

---

## Step 6: Test Core Endpoints

### 6.1 — GET /api/chats (List Chats)

```bash
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" | jq
```

**Expected**: `200` with paginated results:
```json
{
  "success": true,
  "data": {
    "items": [
      { "id": "...", "title": "Weather Assistant Chat", ... },
      { "id": "...", "title": "Code Help Chat", ... }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 2,
      "totalPages": 1,
      "hasNext": false,
      "hasPrevious": false
    }
  }
}
```

**Save a chatId** for the next tests:
```bash
export CHAT_ID=$(curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.data.items[0].id')
echo "Chat ID: $CHAT_ID"
```

### 6.2 — GET /api/chats/:chatId/history (Chat History)

```bash
curl -s http://localhost:3000/api/chats/$CHAT_ID/history \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" | jq
```

**Expected**: `200` with all 6 messages (3 user + 3 assistant), `"truncated": false`.

### 6.3 — GET /api/chats/:chatId/history (404 for wrong chat)

```bash
curl -s -w "\nHTTP Status: %{http_code}\n" \
  http://localhost:3000/api/chats/00000000-0000-0000-0000-000000000000/history \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN"
```

**Expected**: `404` — `"Chat not found"`.

### 6.4 — POST /api/chats/:chatId/completion (AI Completion — SSE Streaming)

```bash
curl -N http://localhost:3000/api/chats/$CHAT_ID/completion \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": "Hello, what can you help me with?"}'
```

**Expected**: SSE stream with events:
```
event: thinking
data: {"status":"processing"}

event: text_delta
data: {"content":"I"}

event: text_delta
data: {"content":" can"}

... (more text_delta events)

event: done
data: {"usage":{"promptTokens":...,"completionTokens":...}}
```

### 6.5 — POST /api/chats/:chatId/completion (Validation — empty message)

```bash
curl -s -w "\nHTTP Status: %{http_code}\n" \
  http://localhost:3000/api/chats/$CHAT_ID/completion \
  -X POST \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": ""}'
```

**Expected**: `422` — Validation failed.

---

## Step 7: Test Feature Flags (Strategy Pattern)

### 7.1 — View Current Feature Flags

```bash
curl -s http://localhost:3000/admin/feature-flags | jq
```

**Expected**:
```json
{
  "success": true,
  "data": {
    "STREAMING_ENABLED": true,
    "PAGINATION_LIMIT": 20,
    "AI_TOOLS_ENABLED": true,
    "CHAT_HISTORY_ENABLED": true
  }
}
```

### 7.2 — Test STREAMING_ENABLED = false (JSON response instead of SSE)

Stop the server (Ctrl+C), change `.env`:
```
FF_STREAMING_ENABLED=false
```
Restart: `npm run dev`

```bash
curl -s http://localhost:3000/api/chats/$CHAT_ID/completion \
  -X POST \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": "Hello!"}' | jq
```

**Expected**: Regular JSON response (NOT SSE stream):
```json
{
  "success": true,
  "data": {
    "message": { "role": "assistant", "content": "..." },
    "usage": { "promptTokens": ..., "completionTokens": ... }
  }
}
```

### 7.3 — Test PAGINATION_LIMIT (caps list size)

Change `.env`:
```
FF_PAGINATION_LIMIT=1
```
Restart server, then:

```bash
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" | jq '.data.pagination'
```

**Expected**: `"limit": 1`, `"totalPages": 2`, `"hasNext": true` (only 1 chat per page).

### 7.4 — Test CHAT_HISTORY_ENABLED = false (Truncated history)

Change `.env`:
```
FF_CHAT_HISTORY_ENABLED=false
```
Restart server, then:

```bash
curl -s http://localhost:3000/api/chats/$CHAT_ID/history \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" | jq
```

**Expected**: `"truncated": true` or `"truncated": false` (depends on message count vs limit of 10). With 6 seed messages, truncated will be `false` since 6 < 10. To truly test, create a chat with 15+ messages.

### 7.5 — Test AI_TOOLS_ENABLED = true (Tool calling — Weather)

Make sure `.env` has:
```
FF_STREAMING_ENABLED=true
FF_AI_TOOLS_ENABLED=true
```
Restart server, then:

```bash
curl -N http://localhost:3000/api/chats/$CHAT_ID/completion \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": "What is the weather in San Francisco right now?"}'
```

**Expected**: SSE stream includes tool_execution event:
```
event: thinking
data: {"status":"processing"}

event: tool_execution
data: {"toolName":"getCurrentWeather","args":{"location":"San Francisco, CA"}}

event: tool_result
data: {"toolName":"getCurrentWeather","result":{"location":"San Francisco, CA","temperature":15,...}}

event: text_delta
data: {"content":"The weather in San Francisco..."}

event: done
data: {"usage":{...}}
```

### 7.6 — Test Runtime Feature Flag Reload (No restart needed)

While the server is running, call the reload endpoint:

```bash
# First, manually change an env var in .env (e.g., FF_PAGINATION_LIMIT=5)
# Then reload:
curl -s -X POST http://localhost:3000/admin/feature-flags/reload | jq
```

**Expected**: Returns updated flags. Subsequent requests use new values WITHOUT restarting the server.

---

## Step 8: Test Route-Specific Middleware

### 8.1 — Rate Limiting (route-specific, NOT global)

The completion endpoint allows 10 requests per minute. Fire many quickly:

```bash
for i in $(seq 1 12); do
  echo "Request $i:"
  curl -s -w "HTTP %{http_code}\n" -o /dev/null \
    http://localhost:3000/api/chats/$CHAT_ID/completion \
    -X POST \
    -H "x-firebase-appcheck: valid-token" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"message": "test"}'
done
```

**Expected**: First 10 return `200`, requests 11-12 return `429` — `"Too many requests"`.

Rate limit headers should be present:
```bash
curl -sI http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" | grep -i ratelimit
```

**Expected**:
```
X-RateLimit-Limit: 30
X-RateLimit-Remaining: 29
X-RateLimit-Reset: ...
```

---

## Step 9: Test Multi-Client Support

```bash
# Web client (default)
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" | jq '.success'

# Mobile client
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-client-type: mobile" | jq '.success'

# Desktop client
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-client-type: desktop" | jq '.success'
```

**Expected**: All return `200` with `"success": true`. Server logs show different `clientType` values.

---

## Step 10: Test Different User Tiers

Use the tokens from the seed output:

```bash
# Enterprise user
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer <ENTERPRISE_TOKEN>" | jq '.data.items | length'

# Startup user
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer <STARTUP_TOKEN>" | jq '.data.items | length'

# Individual user
curl -s http://localhost:3000/api/chats \
  -H "x-firebase-appcheck: valid-token" \
  -H "Authorization: Bearer <INDIVIDUAL_TOKEN>" | jq '.data.items | length'
```

**Expected**: Each user sees only THEIR chats (2 each). Users cannot access each other's chats.

---

## Step 11: Run Automated Tests

```bash
# Unit + Integration tests (114 tests)
npm test

# With coverage report
npm run test:coverage
```

**Expected**: All 114 tests pass.

---

## Step 12: Test Docker Build

```bash
# Stop the dev server (Ctrl+C) and local postgres
docker compose down

# Build and run everything in Docker
docker compose up --build
```

**Expected**: Both `postgres` and `app` containers start. App auto-runs migrations and starts on port 3000. Re-run Steps 4-10 above to verify.

---

## Requirements Checklist

| # | Requirement | How to Verify | Step |
|---|-------------|---------------|------|
| 1 | Node.js + TypeScript | `npx tsc --noEmit` → 0 errors | — |
| 2 | Prisma ORM | `prisma/schema.prisma` exists, migrations run | 2 |
| 3 | PostgreSQL | Docker postgres container runs | 1 |
| 4 | JWT Auth (mocked) | Step 5.3, 5.4 | 5 |
| 5 | Firebase App Check (mocked) | Step 5.1, 5.2 | 5 |
| 6 | SSE Streaming | Step 6.4 | 6 |
| 7 | GET /api/chats | Step 6.1 | 6 |
| 8 | GET /api/chats/:chatId/history | Step 6.2, 6.3 | 6 |
| 9 | POST /api/chats/:chatId/completion | Step 6.4 | 6 |
| 10 | Middleware order (6 layers) | Steps 5.1→5.8 | 5 |
| 11 | Route-specific rate limiting | Step 8.1 | 8 |
| 12 | Dependency Injection (tsyringe) | `src/container.ts` | — |
| 13 | Service Pattern | `src/domain/chat/chat.service.ts` | — |
| 14 | Repository Pattern | `src/domain/chat/chat.repository.ts` | — |
| 15 | Singleton Pattern | DB, Logger, Config, FeatureFlags | — |
| 16 | Strategy Pattern | Steps 7.2, 7.4 | 7 |
| 17 | Feature flag: STREAMING_ENABLED | Step 7.2 | 7 |
| 18 | Feature flag: PAGINATION_LIMIT | Step 7.3 | 7 |
| 19 | Feature flag: AI_TOOLS_ENABLED | Step 7.5 | 7 |
| 20 | Feature flag: CHAT_HISTORY_ENABLED | Step 7.4 | 7 |
| 21 | Runtime flag reload | Step 7.6 | 7 |
| 22 | Config management (Zod) | `src/config/app.config.ts` | — |
| 23 | Structured logging (Winston) | Server terminal output | 5.8 |
| 24 | DB connection management | `src/infrastructure/database/prisma.client.ts` | — |
| 25 | Consistent error format | Step 5.7 | 5 |
| **BONUS** | | | |
| B1 | Vercel AI SDK | `streamText` + `generateText` used | 6.4, 7.2 |
| B2 | Mocked tool (getCurrentWeather) | Step 7.5 | 7 |
| B3 | Event system (thinking/tool/done) | Step 7.5 SSE events | 7 |
| B4 | Unit tests | `npm test` → 114 pass | 11 |
| B5 | Docker setup | Step 12 | 12 |
| B6 | Rate limiting | Step 8.1 | 8 |
