# AI Chat System Backend

A production-grade AI-powered chat backend built with Express 5, TypeScript, Prisma 6, and the Vercel AI SDK. Designed as a case study for clean architecture, dependency injection, feature flags, and real-time streaming.

---

## Architecture Overview

The application follows a **layered architecture** with clear separation of concerns. Every layer communicates through interfaces, enabling testability and loose coupling.

```
┌─────────────────────────────────────────────────────┐
│                   HTTP Layer                        │
│  (Express Routes, Middleware Pipeline)              │
├─────────────────────────────────────────────────────┤
│                Controller Layer                     │
│  (ChatController - request/response handling)       │
├─────────────────────────────────────────────────────┤
│                 Service Layer                       │
│  (ChatService - business logic, strategy selection) │
├─────────────────────────────────────────────────────┤
│               Strategy Layer                        │
│  (Streaming/JSON completion, Full/Truncated history)│
├─────────────────────────────────────────────────────┤
│              Repository Layer                       │
│  (ChatRepo, MessageRepo, UserRepo - data access)   │
├─────────────────────────────────────────────────────┤
│            Infrastructure Layer                     │
│  (Prisma DB, OpenAI Provider, Winston Logger,       │
│   Event Emitter, Feature Flag Service)              │
└─────────────────────────────────────────────────────┘
```

---

## Tech Stack

| Category           | Technology                            |
|--------------------|---------------------------------------|
| Runtime            | Node.js 22                            |
| Language           | TypeScript 5.9                        |
| Framework          | Express 5                             |
| ORM                | Prisma 6                              |
| Database           | PostgreSQL 16                         |
| AI Integration     | Vercel AI SDK (`ai` + `@ai-sdk/openai`) |
| DI Container       | tsyringe                              |
| Validation         | Zod 4                                 |
| Logging            | Winston 3                             |
| Auth               | JSON Web Tokens (jsonwebtoken)        |
| Testing            | Jest 30, jest-mock-extended, Supertest|
| Containerization   | Docker, Docker Compose                |

---

## Design Patterns Applied

| Pattern                | Where Used                                  | Purpose                                                                 |
|------------------------|---------------------------------------------|-------------------------------------------------------------------------|
| **Strategy**           | Completion (Streaming/JSON), History (Full/Truncated) | Swap behavior at runtime based on feature flags                         |
| **Repository**         | ChatRepository, MessageRepository, UserRepository     | Abstract data access behind interfaces for testability                  |
| **Dependency Injection** | tsyringe container with DI_TOKENS           | Decouple class instantiation from usage; enable mock injection in tests |
| **Singleton**          | Logger, Database, AppConfig, FeatureFlagService       | Ensure a single shared instance of infrastructure services              |
| **Factory**            | `createApp()`, `createChatRoutes()`          | Encapsulate object creation and wiring logic                            |
| **Middleware Pipeline** | Express middleware chain                    | Compose cross-cutting concerns (auth, logging, validation) declaratively|
| **Observer**           | TypedEventEmitter for streaming events       | Decouple event producers from consumers during SSE streaming            |
| **Template Method**    | AppError base class with subclasses          | Define error structure once; specialize per error type                  |

---

## Prerequisites

- **Node.js** >= 22
- **PostgreSQL** >= 16
- **npm** >= 10
- **Docker** and **Docker Compose** (optional, for containerized setup)

---

## Getting Started

### Local Development Setup

1. **Clone the repository** and install dependencies:

```bash
git clone <repository-url>
cd ai-chat-backend
npm install
```

2. **Configure environment** variables by copying the example:

```bash
cp .env .env.local  # edit values as needed
```

Required variables at minimum:
- `DATABASE_URL` -- PostgreSQL connection string
- `JWT_SECRET` -- minimum 16 characters
- `OPENAI_API_KEY` -- your OpenAI API key

3. **Set up the database**:

```bash
# Run migrations
npm run db:migrate

# Generate Prisma client
npm run db:generate

# Seed test data (creates users, chats, messages, and prints JWT tokens)
npm run db:seed
```

4. **Start the development server**:

```bash
npm run dev
```

The server starts on `http://localhost:3000` with hot-reload via nodemon.

---

### Docker Setup

1. **Build and start** all services:

```bash
docker compose up -d --build
```

This starts PostgreSQL 16 and the application container. The app waits for PostgreSQL to be healthy, runs `prisma migrate deploy`, then starts.

2. **View logs**:

```bash
docker compose logs -f app
```

3. **Stop services**:

```bash
docker compose down
```

4. **Stop and remove volumes** (destroys database data):

```bash
docker compose down -v
```

Environment variables can be configured via a `.env` file in the project root or passed directly to `docker compose`.

---

## API Documentation

All API endpoints under `/api` require authentication headers. Admin and health endpoints do not require authentication.

### Authentication Headers

| Header                 | Required | Description                                |
|------------------------|----------|--------------------------------------------|
| `Authorization`        | Yes      | `Bearer <JWT>` -- JWT with `sub`, `email`, `tier` claims |
| `x-firebase-appcheck`  | Yes      | Firebase App Check token (any non-"invalid" value in dev) |
| `x-client-type`        | No       | Client platform: `web`, `mobile`, or `desktop` (defaults to `web`) |

**JWT Payload Structure:**

```json
{
  "sub": "user-uuid",
  "email": "user@example.com",
  "tier": "enterprise"
}
```

Tiers: `enterprise`, `startup`, `individual`.

---

### GET /health

Health check endpoint. No authentication required.

**Response (200):**

```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "database": "connected",
    "uptime": 1234.56,
    "timestamp": "2025-01-01T00:00:00.000Z"
  },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

---

### GET /api/chats

List the authenticated user's chats with cursor-based pagination.

**Query Parameters:**

| Parameter | Type   | Default | Description                    |
|-----------|--------|---------|--------------------------------|
| `page`    | number | 1       | Page number (min: 1)           |
| `limit`   | number | FF value| Items per page (min: 1, max: 100, capped by `PAGINATION_LIMIT` feature flag) |

**Rate Limit:** 30 requests per 60 seconds.

**Response (200):**

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "chat-uuid",
        "userId": "user-uuid",
        "title": "Weather Assistant Chat",
        "lastMessageAt": "2025-01-01T00:00:00.000Z",
        "createdAt": "2025-01-01T00:00:00.000Z",
        "updatedAt": "2025-01-01T00:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 5,
      "totalPages": 1,
      "hasNext": false,
      "hasPrevious": false
    }
  },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

---

### GET /api/chats/:chatId/history

Retrieve message history for a specific chat. Returns full or truncated history based on the `CHAT_HISTORY_ENABLED` feature flag.

**Path Parameters:**

| Parameter | Type | Description              |
|-----------|------|--------------------------|
| `chatId`  | UUID | The chat's unique identifier |

**Rate Limit:** 30 requests per 60 seconds.

**Response (200):**

```json
{
  "success": true,
  "data": {
    "messages": [
      {
        "id": "message-uuid",
        "chatId": "chat-uuid",
        "role": "USER",
        "content": "What is the weather in San Francisco?",
        "metadata": null,
        "createdAt": "2025-01-01T00:00:00.000Z"
      },
      {
        "id": "message-uuid",
        "chatId": "chat-uuid",
        "role": "ASSISTANT",
        "content": "The weather in San Francisco is currently foggy...",
        "metadata": null,
        "createdAt": "2025-01-01T00:01:00.000Z"
      }
    ],
    "truncated": false,
    "total": 2
  },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

When `CHAT_HISTORY_ENABLED` is `false`, only the last 10 messages are returned and `truncated` will be `true` if the chat has more.

---

### POST /api/chats/:chatId/completion

Send a message and receive an AI completion. Supports both SSE streaming and JSON response modes, controlled by the `STREAMING_ENABLED` feature flag.

**Path Parameters:**

| Parameter | Type | Description              |
|-----------|------|--------------------------|
| `chatId`  | UUID | The chat's unique identifier |

**Request Body:**

```json
{
  "message": "What is the weather like in Tokyo?"
}
```

`message` must be 1-10,000 characters.

**Rate Limit:** 10 requests per 60 seconds.

#### SSE Streaming Response (when `STREAMING_ENABLED=true`)

The response is a `text/event-stream` with the following event types:

| Event              | Payload                              | Description                        |
|--------------------|--------------------------------------|------------------------------------|
| `thinking`         | `{ "status": "processing" }`         | AI has started processing          |
| `text_delta`       | `{ "content": "partial text" }`      | Incremental text chunk             |
| `tool_execution`   | `{ "toolName": "...", "args": {...} }` | Tool call initiated (if tools enabled) |
| `tool_result`      | `{ "toolName": "...", "result": {...} }` | Tool call result returned          |
| `done`             | `{ "usage": { ... } }`              | Stream complete with token usage   |
| `error`            | `{ "message": "..." }`              | Error occurred during generation   |

**Example SSE stream:**

```
event: thinking
data: {"status":"processing"}

event: text_delta
data: {"content":"The weather"}

event: text_delta
data: {"content":" in Tokyo is"}

event: done
data: {"usage":{"promptTokens":50,"completionTokens":30,"totalTokens":80}}
```

#### JSON Response (when `STREAMING_ENABLED=false`)

**Response (200):**

```json
{
  "success": true,
  "data": {
    "message": {
      "role": "assistant",
      "content": "The weather in Tokyo is currently sunny..."
    },
    "usage": {
      "promptTokens": 50,
      "completionTokens": 30,
      "totalTokens": 80
    },
    "toolCalls": []
  },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

---

### GET /admin/feature-flags

Retrieve all current feature flag values. No authentication required.

**Response (200):**

```json
{
  "success": true,
  "data": {
    "STREAMING_ENABLED": true,
    "PAGINATION_LIMIT": 20,
    "AI_TOOLS_ENABLED": false,
    "CHAT_HISTORY_ENABLED": true,
    "RATE_LIMIT_PER_MINUTE": 30
  },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

---

### POST /admin/feature-flags/reload

Reload feature flags from environment variables at runtime. No authentication required.

**Response (200):**

```json
{
  "success": true,
  "data": {
    "message": "Feature flags reloaded successfully",
    "flags": {
      "STREAMING_ENABLED": true,
      "PAGINATION_LIMIT": 20,
      "AI_TOOLS_ENABLED": false,
      "CHAT_HISTORY_ENABLED": true,
      "RATE_LIMIT_PER_MINUTE": 30
    }
  },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

---

## Feature Flags

Feature flags allow runtime behavior changes without redeployment. They are loaded from environment variables with the `FF_` prefix.

| Flag                    | Type    | Default | Env Variable               | Description                                 |
|-------------------------|---------|---------|-----------------------------|---------------------------------------------|
| `STREAMING_ENABLED`     | boolean | `true`  | `FF_STREAMING_ENABLED`      | Enable SSE streaming for AI completions     |
| `PAGINATION_LIMIT`      | number  | `20`    | `FF_PAGINATION_LIMIT`       | Max items per page (validated: 10-100)      |
| `AI_TOOLS_ENABLED`      | boolean | `false` | `FF_AI_TOOLS_ENABLED`       | Enable AI tool calling (e.g., weather tool) |
| `CHAT_HISTORY_ENABLED`  | boolean | `true`  | `FF_CHAT_HISTORY_ENABLED`   | Enable full chat history retrieval          |
| `RATE_LIMIT_PER_MINUTE` | number  | `30`    | `FF_RATE_LIMIT_PER_MINUTE`  | Max API requests per minute per user (1-1000) |

### Configuring Feature Flags

Set environment variables before starting the server:

```bash
FF_STREAMING_ENABLED=false
FF_PAGINATION_LIMIT=50
FF_AI_TOOLS_ENABLED=true
FF_CHAT_HISTORY_ENABLED=true
FF_RATE_LIMIT_PER_MINUTE=30
```

### Runtime Reload

Feature flags can be reloaded without restarting the server using either method:

1. **HTTP endpoint**: `POST /admin/feature-flags/reload`
2. **SIGHUP signal**: `kill -HUP <pid>` (useful in Docker or process managers)

After updating environment variables, call reload to pick up the new values.

---

## Error Responses

All errors follow a consistent format:

```json
{
  "success": false,
  "error": {
    "message": "Description of the error",
    "statusCode": 400,
    "details": ["optional validation details"]
  },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

| Status Code | Error Type          | Description                       |
|-------------|---------------------|-----------------------------------|
| 400         | Validation Error    | Request body/params/query invalid |
| 401         | Unauthorized Error  | Missing or invalid auth token     |
| 403         | Forbidden           | Feature flag disabled             |
| 404         | Not Found Error     | Resource does not exist           |
| 429         | Rate Limit Error    | Too many requests                 |
| 500         | Internal Server Error | Unexpected server error          |

Rate limit headers are included on all API responses:

- `X-RateLimit-Limit` -- Maximum requests in window
- `X-RateLimit-Remaining` -- Remaining requests
- `X-RateLimit-Reset` -- Window reset time (Unix timestamp)

---

## Testing

Run the test suite:

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage report
npm run test:coverage
```

The project uses Jest with `ts-jest` for TypeScript support and `jest-mock-extended` for creating typed mocks of interfaces. Tests are located in `src/__tests__/`.

---

## Project Structure

```
ai-chat-backend/
├── prisma/
│   └── schema.prisma              # Database schema (User, Chat, Message)
├── src/
│   ├── config/
│   │   ├── app.config.ts          # Zod-validated environment configuration
│   │   ├── constants.ts           # Application constants (rate limits, sizes)
│   │   ├── feature-flags.config.ts# Feature flag defaults loader
│   │   └── index.ts
│   ├── domain/
│   │   ├── chat/
│   │   │   ├── chat.controller.ts # Request handlers for chat endpoints
│   │   │   ├── chat.entity.ts     # Chat type definition
│   │   │   ├── chat.repository.interface.ts
│   │   │   ├── chat.repository.ts # Prisma-backed chat data access
│   │   │   ├── chat.routes.ts     # Route definitions with middleware
│   │   │   ├── chat.service.interface.ts
│   │   │   └── chat.service.ts    # Chat business logic
│   │   ├── message/
│   │   │   ├── message.entity.ts  # Message type + MessageHistoryResult
│   │   │   ├── message.repository.interface.ts
│   │   │   └── message.repository.ts
│   │   └── user/
│   │       ├── user.entity.ts
│   │       ├── user.repository.interface.ts
│   │       └── user.repository.ts
│   ├── features/
│   │   ├── feature-flag.interface.ts
│   │   ├── feature-flag.service.ts # Runtime feature flag management
│   │   ├── feature-flag.types.ts   # Flag definitions and type map
│   │   └── strategies/
│   │       ├── strategy.interface.ts        # ICompletionStrategy, IHistoryStrategy
│   │       ├── streaming.strategy.ts        # SSE streaming completion
│   │       ├── json-response.strategy.ts    # JSON completion fallback
│   │       ├── full-history.strategy.ts     # Full message history
│   │       └── truncated-history.strategy.ts# Last N messages only
│   ├── infrastructure/
│   │   ├── ai/
│   │   │   ├── ai-provider.interface.ts
│   │   │   └── openai.provider.ts  # OpenAI model + weather tool
│   │   ├── database/
│   │   │   └── prisma.client.ts    # Prisma client wrapper with health check
│   │   ├── events/
│   │   │   ├── event-emitter.interface.ts
│   │   │   └── event-emitter.ts    # Typed event emitter for streaming events
│   │   └── logger/
│   │       ├── logger.interface.ts
│   │       └── winston.logger.ts   # Winston logger with env-based formatting
│   ├── middleware/
│   │   ├── app-check.middleware.ts        # Firebase App Check verification
│   │   ├── auth.middleware.ts             # JWT authentication
│   │   ├── client-type.middleware.ts      # Client platform detection
│   │   ├── error-handler.middleware.ts    # Global error handler
│   │   ├── feature-check.middleware.ts    # Feature flag gate
│   │   ├── logging.middleware.ts          # Request/response logging
│   │   ├── rate-limiter.middleware.ts     # Per-route rate limiting
│   │   └── request-validation.middleware.ts# Zod schema validation
│   ├── shared/
│   │   ├── errors/
│   │   │   ├── app-error.ts       # Base error class
│   │   │   ├── not-found.error.ts
│   │   │   ├── rate-limit.error.ts
│   │   │   ├── unauthorized.error.ts
│   │   │   ├── validation.error.ts
│   │   │   └── index.ts
│   │   ├── types/
│   │   │   ├── api-response.types.ts
│   │   │   ├── client-type.enum.ts
│   │   │   ├── express.d.ts       # Express Request augmentation
│   │   │   ├── pagination.types.ts
│   │   │   └── index.ts
│   │   ├── utils/
│   │   │   ├── async-handler.ts   # Async error wrapper for routes
│   │   │   ├── response.helper.ts # Standardized API response builder
│   │   │   └── index.ts
│   │   └── validators/
│   │       ├── chat.validators.ts # Chat endpoint Zod schemas
│   │       ├── common.validators.ts# Shared validators (UUID, pagination)
│   │       └── index.ts
│   ├── __tests__/
│   │   └── unit/
│   │       └── services/
│   │           └── feature-flag.service.test.ts
│   ├── app.ts                     # Express app factory (middleware + routes)
│   ├── container.ts               # DI container setup with tsyringe
│   └── main.ts                    # Application bootstrap + graceful shutdown
├── tools/
│   └── seed.ts                    # Database seeder (users, chats, messages, JWT tokens)
├── .dockerignore
├── .env
├── docker-compose.yml
├── Dockerfile
├── jest.config.ts
├── package.json
└── tsconfig.json
```

---

## Environment Variables

| Variable                  | Required | Default                           | Description                              |
|---------------------------|----------|-----------------------------------|------------------------------------------|
| `NODE_ENV`                | No       | `development`                     | Environment: development, production, test |
| `PORT`                    | No       | `3000`                            | Server port                              |
| `HOST`                    | No       | `0.0.0.0`                         | Server host                              |
| `DATABASE_URL`            | Yes      | --                                | PostgreSQL connection string             |
| `JWT_SECRET`              | Yes      | `dev-secret-change-in-production` | JWT signing secret (min 16 chars)        |
| `OPENAI_API_KEY`          | No       | --                                | OpenAI API key                           |
| `AI_MODEL`                | No       | `gpt-4o-mini`                     | OpenAI model identifier                  |
| `FF_STREAMING_ENABLED`    | No       | `true`                            | Enable SSE streaming completions         |
| `FF_PAGINATION_LIMIT`     | No       | `20`                              | Max items per page (10-100)              |
| `FF_AI_TOOLS_ENABLED`     | No       | `false`                           | Enable AI tool calling                   |
| `FF_CHAT_HISTORY_ENABLED` | No       | `true`                            | Enable full chat history                 |
| `FF_RATE_LIMIT_PER_MINUTE`| No       | `30`                              | Max API requests per minute per user (1-1000) |
| `RATE_LIMIT_WINDOW_MS`    | No       | `60000`                           | Rate limit window in milliseconds        |
| `RATE_LIMIT_MAX_REQUESTS` | No       | `30`                              | Max requests per window                  |
| `LOG_LEVEL`               | No       | `info`                            | Log level: error, warn, info, debug      |

---

## Scripts

| Script              | Description                                    |
|---------------------|------------------------------------------------|
| `npm run dev`       | Start development server with hot reload       |
| `npm run build`     | Compile TypeScript to `dist/`                  |
| `npm start`         | Run compiled application                       |
| `npm test`          | Run test suite                                 |
| `npm run test:watch`| Run tests in watch mode                        |
| `npm run test:coverage` | Run tests with coverage report             |
| `npm run db:migrate`| Run Prisma migrations (development)            |
| `npm run db:migrate:deploy` | Run Prisma migrations (production)      |
| `npm run db:generate`| Generate Prisma client                        |
| `npm run db:seed`   | Seed database with test data                   |
| `npm run db:studio` | Open Prisma Studio GUI                         |
| `npm run lint`      | Lint source code                               |
| `npm run lint:fix`  | Lint and auto-fix                              |
| `npm run format`    | Format code with Prettier                      |
| `npm run docker:up` | Start Docker containers                        |
| `npm run docker:down`| Stop Docker containers                        |
| `npm run docker:build`| Build Docker images                           |
