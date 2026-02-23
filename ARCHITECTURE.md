# Architecture Documentation

This document provides a detailed technical overview of the AI Chat System Backend architecture, covering design decisions, patterns, and implementation rationale.

---

## Architecture Overview

The system is built as a **layered monolith** with strict boundaries between layers. Each layer communicates through TypeScript interfaces, ensuring that concrete implementations can be swapped without affecting consumers. The dependency injection container (`tsyringe`) wires everything together at boot time.

### Core Architectural Principles

1. **Interface-driven design** -- Every service, repository, and infrastructure component has an interface. Business logic never depends on concrete classes.
2. **Composition over inheritance** -- Behavior varies through strategy injection, not class hierarchies.
3. **Fail-fast configuration** -- Environment variables are validated at startup via Zod schemas. Invalid configuration halts the process immediately.
4. **Graceful degradation** -- Feature flags allow runtime behavior changes. Streaming can be disabled, history can be truncated, tools can be toggled -- all without redeployment.

---

## Layer Diagram

```
┌──────────────────────────────────────────────────────────────┐
│                         Client                               │
│              (Web / Mobile / Desktop)                         │
└──────────────────────┬───────────────────────────────────────┘
                       │ HTTP / SSE
┌──────────────────────▼───────────────────────────────────────┐
│                  Middleware Pipeline                          │
│  ┌──────────┐ ┌──────┐ ┌────────────┐ ┌─────────┐          │
│  │ AppCheck │→│ Auth │→│ ClientType │→│ Logging │           │
│  └──────────┘ └──────┘ └────────────┘ └─────────┘          │
│  Route-specific: ┌───────────┐ ┌────────────┐               │
│                  │RateLimiter│ │ Validation │               │
│                  └───────────┘ └────────────┘               │
├──────────────────────────────────────────────────────────────┤
│                    Controller Layer                           │
│                   (ChatController)                            │
│           Extracts userId, delegates to service               │
├──────────────────────────────────────────────────────────────┤
│                     Service Layer                             │
│                    (ChatService)                              │
│      Orchestrates business logic, selects strategies          │
├──────────────────────────────────────────────────────────────┤
│                    Strategy Layer                             │
│  ┌─────────────────────┐  ┌──────────────────────┐          │
│  │ ICompletionStrategy │  │  IHistoryStrategy    │          │
│  ├─────────────────────┤  ├──────────────────────┤          │
│  │ StreamingStrategy   │  │ FullHistoryStrategy  │          │
│  │ JsonResponseStrategy│  │ TruncatedHistory...  │          │
│  └─────────────────────┘  └──────────────────────┘          │
├──────────────────────────────────────────────────────────────┤
│                   Repository Layer                            │
│  ┌────────────────┐ ┌──────────────────┐ ┌──────────────┐   │
│  │ ChatRepository │ │ MessageRepository│ │UserRepository│   │
│  └────────────────┘ └──────────────────┘ └──────────────┘   │
├──────────────────────────────────────────────────────────────┤
│                  Infrastructure Layer                         │
│  ┌──────────────┐ ┌──────────────┐ ┌─────────────────────┐  │
│  │ PrismaDB     │ │ OpenAI       │ │ FeatureFlagService  │  │
│  │ (PostgreSQL) │ │ Provider     │ │ (env-based flags)   │  │
│  └──────────────┘ └──────────────┘ └─────────────────────┘  │
│  ┌──────────────┐ ┌──────────────┐                           │
│  │ WinstonLogger│ │ EventEmitter │                           │
│  └──────────────┘ └──────────────┘                           │
└──────────────────────────────────────────────────────────────┘
```

---

## Design Patterns -- Code-Level Explanations

### 1. Strategy Pattern

The Strategy pattern is the central behavioral pattern in this system. It allows the application to switch between fundamentally different execution paths based on feature flag state, without any conditional branching in the service layer.

**Completion Strategies:**

```
ICompletionStrategy
├── StreamingStrategy     (FF_STREAMING_ENABLED = true)
└── JsonResponseStrategy  (FF_STREAMING_ENABLED = false)
```

The `ChatService` resolves both strategies via DI and selects at runtime:

```typescript
// In ChatService.handleCompletion():
const streamingEnabled = this.featureFlags.getValue<boolean>('STREAMING_ENABLED');
const strategy = streamingEnabled ? this.streamingStrategy : this.jsonStrategy;
await strategy.execute({ chatId, message, userId, req, res });
```

**History Strategies:**

```
IHistoryStrategy
├── FullHistoryStrategy       (FF_CHAT_HISTORY_ENABLED = true)
└── TruncatedHistoryStrategy  (FF_CHAT_HISTORY_ENABLED = false)
```

The `TruncatedHistoryStrategy` returns only the last 10 messages (configured via `APP_CONSTANTS.TRUNCATED_HISTORY_LIMIT`) and reports whether the result was truncated. The `FullHistoryStrategy` returns all messages in chronological order.

**Why Strategy and not simple if/else:** Each strategy encapsulates its own dependencies (e.g., `StreamingStrategy` needs `IEventEmitter`, `JsonResponseStrategy` does not). The Strategy pattern keeps each path self-contained and independently testable.

### 2. Repository Pattern

Every data access operation is abstracted behind an interface:

```
IChatRepository
├── findByUserId(userId, pagination) → PaginatedResult<Chat>
├── findById(chatId) → Chat | null
├── findByIdAndUserId(chatId, userId) → Chat | null
├── create(data) → Chat
└── updateLastMessageAt(chatId) → void

IMessageRepository
├── findByChatId(chatId, limit?) → Message[]
├── countByChatId(chatId) → number
└── create(data) → Message

IUserRepository
├── findById(id) → User | null
├── findByEmail(email) → User | null
└── create(data) → User
```

Concrete implementations use Prisma. The interfaces live alongside their domain entities, while implementations are injected via the DI container. This means tests can use `jest-mock-extended` to create typed mocks without any database.

### 3. Dependency Injection Container

The DI container is configured in `container.ts` using `tsyringe`. All tokens are defined as string constants in `DI_TOKENS`:

```typescript
export const DI_TOKENS = {
  Logger: 'ILogger',
  Database: 'IDatabaseClient',
  AIProvider: 'IAIProvider',
  EventEmitter: 'IEventEmitter',
  AppConfig: 'AppConfig',
  FeatureFlagService: 'IFeatureFlagService',
  ChatRepository: 'IChatRepository',
  // ... etc
} as const;
```

**Registration strategy:**
- **Singletons** for infrastructure (Logger, Database, AppConfig, FeatureFlagService, EventEmitter, AIProvider) -- these are expensive to create or must maintain state.
- **Transient** for repositories, services, and strategies -- cheap to create, stateless.

**Lazy loading:** Dependencies are imported via `require()` in `registerDependencies()` rather than top-level imports. This ensures the DI container is fully configured before any class constructors run, preventing circular dependency issues with decorators.

### 4. Observer Pattern (Event Emitter)

The `TypedEventEmitter` wraps Node.js `EventEmitter` with a strongly-typed interface:

```typescript
interface StreamingEvents {
  'completion:thinking':       { chatId: string };
  'completion:tool_execution': { chatId: string; toolName: string };
  'completion:done':           { chatId: string; usage?: unknown };
  'completion:error':          { chatId: string; error: string };
}
```

The `StreamingStrategy` emits events during the SSE streaming lifecycle. External consumers (logging, analytics, monitoring) can subscribe without the strategy needing to know about them. This decouples the streaming execution from any cross-cutting observation logic.

### 5. Factory Pattern

Two factory functions create complex wired-up objects:

- **`createApp()`** in `app.ts` -- Builds the Express application with the full middleware pipeline and route registration. Keeps `main.ts` focused on bootstrap concerns.
- **`createChatRoutes()`** in `chat.routes.ts` -- Resolves the `ChatController` from the container and wires routes with route-specific middleware (rate limiter, validation).

### 6. Error Hierarchy (Template Method)

All application errors extend `AppError`, which defines the common structure:

```
AppError (base)
├── statusCode: number
├── message: string
└── details?: unknown

Subclasses:
├── NotFoundError      (404)
├── ValidationError    (400, with field-level details)
├── UnauthorizedError  (401)
└── RateLimitError     (429)
```

The `errorHandlerMiddleware` checks `err instanceof AppError` to determine whether to expose the error details to the client or return a generic 500. This provides a consistent error contract while protecting against information leakage from unexpected errors.

---

## Middleware Pipeline -- Order and Rationale

The middleware chain is applied to all `/api` routes in a specific order. Each middleware depends on the work done by previous ones.

```
Request
  │
  ▼
1. App Check Middleware      ─── Verify x-firebase-appcheck header
  │                              Reject immediately if missing/invalid
  ▼
2. Auth Middleware            ─── Verify JWT from Authorization header
  │                              Attach req.user (id, email, tier)
  ▼
3. Client Type Middleware     ─── Read x-client-type header
  │                              Set req.clientType (web/mobile/desktop)
  ▼
4. Logging Middleware         ─── Generate request ID (UUID v4)
  │                              Set X-Request-Id response header
  │                              Log request start (with userId from step 2)
  │                              Log response finish (statusCode, duration)
  ▼
5. Rate Limiter (per-route)  ─── Applied inside route definitions
  │                              Keyed by userId + method + path
  │                              In-memory store with periodic cleanup
  ▼
6. Request Validation         ─── Applied inside route definitions
  │                              Zod schema validation for body/params/query
  │                              Collects all errors before throwing
  ▼
7. Route Handler              ─── Controller method execution
  │
  ▼
Error Handler Middleware      ─── Catches all thrown errors
                                  Maps AppError to structured response
                                  Returns 500 for unexpected errors
```

**Why this order matters:**

- **App Check before Auth**: Reject spoofed requests before doing any JWT verification work.
- **Auth before Client Type**: Client type middleware does not require auth, but logging does need `userId`, so auth must come first.
- **Logging after Auth + Client Type**: The logging middleware logs `userId` and `clientType`, both of which are set by previous middleware.
- **Rate Limiter is per-route**: Different endpoints have different rate limits (e.g., completion is stricter at 10/min vs. 30/min for list/history).
- **Error Handler is always last**: Express error-handling middleware must be the final `app.use()` call to catch errors from all preceding middleware and routes.

---

## Feature Flag System Design

The feature flag system is designed for simplicity and zero-dependency operation (no external feature flag service required).

### Architecture

```
Environment Variables (FF_*)
          │
          ▼
┌─────────────────────┐
│ FeatureFlagService  │
│ (Singleton)         │
│                     │
│ loadFlags()         │──── Parse env vars by type (boolean/number/string)
│ getValue<T>(name)   │──── Return typed value
│ isEnabled(name)     │──── Boolean convenience method
│ reload()            │──── Re-read env vars at runtime
│ getAllFlags()        │──── Dump all flags (for admin endpoint)
└─────────────────────┘
          │
          ▼
┌─────────────────────┐
│ FEATURE_FLAG_       │
│ DEFINITIONS         │
│ (Type registry)     │
│                     │
│ name, description,  │
│ type, defaultValue, │
│ validate?           │
└─────────────────────┘
```

### Reload Mechanisms

1. **HTTP**: `POST /admin/feature-flags/reload` triggers `featureFlagService.reload()`.
2. **Signal**: `SIGHUP` handler in `main.ts` calls `featureFlagService.reload()`.

Both mechanisms re-read environment variables and re-apply parsing and validation. Invalid values fall back to defaults with a warning log.

### Validation

The `PAGINATION_LIMIT` flag includes a custom validator:

```typescript
validate: (v: unknown) => typeof v === 'number' && v >= 10 && v <= 100
```

If the environment provides a value outside this range, the service logs a warning and falls back to the default value (20). This prevents misconfiguration from causing runtime errors.

The `RATE_LIMIT_PER_MINUTE` flag similarly includes validation:

```typescript
validate: (v: unknown) => typeof v === 'number' && v >= 1 && v <= 1000
```

If the environment provides a value outside the 1-1000 range, the service falls back to the default value (30).

### Strategy Selection Flow

```
Feature Flag State ──► ChatService ──► Strategy Selection
                                           │
              STREAMING_ENABLED=true  ─────┤──► StreamingStrategy
              STREAMING_ENABLED=false ─────┤──► JsonResponseStrategy
                                           │
              CHAT_HISTORY_ENABLED=true ───┤──► FullHistoryStrategy
              CHAT_HISTORY_ENABLED=false ──┤──► TruncatedHistoryStrategy
                                           │
              AI_TOOLS_ENABLED=true ───────┤──► Pass tools to AI SDK
              AI_TOOLS_ENABLED=false ──────┤──► Pass undefined (no tools)
                                           │
              PAGINATION_LIMIT=N ──────────┤──► Cap page size at N
                                           │
              RATE_LIMIT_PER_MINUTE=N ─────┘──► Cap API requests per minute per user at N
```

---

## SSE Streaming Protocol

When `STREAMING_ENABLED` is `true`, the completion endpoint uses Server-Sent Events (SSE) to stream the AI response in real time.

### Connection Setup

```
HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache
Connection: keep-alive
X-Accel-Buffering: no
```

The `X-Accel-Buffering: no` header prevents nginx reverse proxies from buffering the stream.

### Event Lifecycle

```
Client                              Server
  │                                    │
  │──── POST /api/chats/:id/completion │
  │                                    │
  │◄─── event: thinking ──────────────│  (processing started)
  │                                    │
  │◄─── event: text_delta ────────────│  (repeated for each chunk)
  │◄─── event: text_delta ────────────│
  │◄─── event: text_delta ────────────│
  │                                    │
  │     [if AI_TOOLS_ENABLED]          │
  │◄─── event: tool_execution ────────│  (tool call initiated)
  │◄─── event: tool_result ───────────│  (tool call completed)
  │◄─── event: text_delta ────────────│  (AI continues with tool result)
  │                                    │
  │◄─── event: done ──────────────────│  (stream complete with usage)
  │                                    │
  │     Connection closed              │
```

### Error Handling in Streams

If an error occurs mid-stream, the server sends an `error` event and closes the connection. The client should handle this gracefully:

```
event: error
data: {"message":"An error occurred during generation"}
```

Both the AI SDK streaming errors (within the `fullStream` iteration) and unexpected exceptions (in the outer try/catch) result in an error event followed by `res.end()`.

### Tool Calling with Multi-Step

When `AI_TOOLS_ENABLED` is `true`, the AI SDK is configured with `stopWhen: stepCountIs(3)`, allowing up to 3 reasoning steps. This means the AI can call a tool, receive the result, and then continue generating text -- all within a single streaming session.

---

## Database Schema Design Decisions

### Entity Relationships

```
User (1) ──── (N) Chat (1) ──── (N) Message
```

- **Cascade deletes**: Deleting a user cascades to all their chats and messages. Deleting a chat cascades to all its messages.
- **Soft delete not used**: The schema uses hard deletes for simplicity. In production, soft deletes with `deletedAt` timestamps would be preferred.

### Indexing Strategy

```sql
-- Chat lookup by user, ordered by most recent activity
@@index([userId, lastMessageAt(sort: Desc)])

-- Chat lookup by user, ordered by creation date
@@index([userId, createdAt(sort: Desc)])

-- Message lookup by chat, ordered chronologically
@@index([chatId, createdAt(sort: Asc)])
```

The `lastMessageAt` index supports the chat list endpoint, which orders chats by most recent activity (with nulls last). The message index supports both full and truncated history retrieval.

### Table Naming

Prisma models use PascalCase (`Chat`, `Message`, `User`) while the underlying PostgreSQL tables use snake_case plurals (`chats`, `messages`, `users`) via the `@@map()` directive. Column names also use snake_case via `@map()`.

### UUID Primary Keys

All entities use UUID v4 primary keys generated by Prisma (`@default(uuid())`). This avoids sequential ID enumeration attacks and works well in distributed systems.

### Message Metadata

The `Message.metadata` column uses a JSON type (`Prisma.JsonValue`). This stores flexible data like token usage and tool call information from AI completions without requiring schema changes for new metadata fields.

---

## DI Container Design

### Token-Based Resolution

The container uses string tokens instead of class-based tokens. This decouples the consumer from the implementation entirely:

```typescript
// Consumer only knows the interface
@inject(DI_TOKENS.ChatRepository) private readonly chatRepo: IChatRepository

// Container wires the concrete implementation
container.register(DI_TOKENS.ChatRepository, { useClass: ChatRepository });
```

### Registration Lifecycle

```
main.ts: bootstrap()
    │
    ├── registerDependencies()
    │   ├── require() all implementations (lazy)
    │   ├── registerSingleton() for infrastructure
    │   └── register() for repositories, services, strategies
    │
    ├── container.resolve() for Logger, Database, Config
    │
    ├── database.connect()
    │
    └── createApp()
        ├── Middleware references container.resolve() lazily
        └── createChatRoutes() resolves ChatController
```

### Lazy Resolution in Middleware

Global middleware functions (like `errorHandlerMiddleware` and `loggingMiddleware`) call `container.resolve()` inside the request handler, not at import time. This ensures the container is fully configured before any resolution happens.

---

## Error Handling Strategy

### Three Error Categories

1. **Known application errors** (`AppError` subclasses): Created explicitly in business logic. Include appropriate HTTP status codes and optional details. The error handler serializes these directly to the client.

2. **Validation errors**: Created by the request validation middleware from Zod parse failures. Include an array of field-level error messages in the `details` field.

3. **Unexpected errors**: Any `Error` that is not an `AppError`. The error handler logs the full error with stack trace but returns a generic "Internal Server Error" to the client. This prevents information leakage.

### Error Flow

```
Route Handler throws
        │
        ▼
asyncHandler catches ──► calls next(error)
        │
        ▼
errorHandlerMiddleware
        │
        ├── instanceof AppError? ──► Log as warning ──► Return structured error
        │
        └── Not AppError? ──► Log as error (full stack) ──► Return generic 500
```

### Async Error Handling

The `asyncHandler` utility wraps async route handlers:

```typescript
export function asyncHandler(fn: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
```

Without this wrapper, unhandled promise rejections in async route handlers would bypass Express error handling entirely. Every async route handler is wrapped with `asyncHandler` in the route definitions.

---

## Testing Strategy

### Testing Philosophy

The architecture is designed for testability at every layer:

- **Unit tests** mock dependencies via interfaces using `jest-mock-extended`.
- **No database required** for unit tests -- repository interfaces are mocked.
- **Feature flag behavior** is tested by manipulating environment variables in test setup/teardown.

### Test Configuration

```typescript
// jest.config.ts
{
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  setupFiles: ['reflect-metadata'],  // Required for tsyringe decorators
}
```

The `reflect-metadata` setup file is critical -- `tsyringe` decorators (`@injectable`, `@inject`) depend on the Reflect metadata API being available before any test file imports decorated classes.

### Test Organization

```
src/__tests__/
└── unit/
    └── services/
        └── feature-flag.service.test.ts
```

Tests follow the convention of mirroring the source directory structure. The feature flag service test demonstrates the testing approach: create a mock logger, manipulate environment variables, instantiate the service directly (bypassing the DI container), and assert behavior.

### Mocking Strategy

```typescript
const logger = mock<ILogger>();  // jest-mock-extended creates full mock
const service = new FeatureFlagService(logger);  // Direct instantiation
```

By injecting mocks directly, tests avoid the complexity of configuring the full DI container while still verifying that the class correctly interacts with its dependencies.
