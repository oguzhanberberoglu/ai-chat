/**
 * Integration tests for the AI Chat System Backend API.
 *
 * These tests exercise the full Express middleware pipeline (app-check, auth,
 * client-type, validation, rate-limiting, error handling) through supertest,
 * while mocking the Prisma database layer and AI provider so that no external
 * services are required.
 */

import 'reflect-metadata';
import 'dotenv/config';

// --- Environment variables must be set BEFORE any application code is imported ---
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/testdb';
process.env.OPENAI_API_KEY = 'sk-test-key-not-real';
process.env.LOG_LEVEL = 'error'; // suppress noisy logs during tests
process.env.FF_STREAMING_ENABLED = 'false'; // use JSON strategy so completion tests are simpler
process.env.FF_PAGINATION_LIMIT = '20';
process.env.FF_CHAT_HISTORY_ENABLED = 'true';
process.env.FF_AI_TOOLS_ENABLED = 'false';

import { container } from 'tsyringe';
import { Express } from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const uuidv4 = () => crypto.randomUUID();

import { registerDependencies, DI_TOKENS } from '../../container';
import { createApp } from '../../app';
import { clearRateLimitStore } from '../../middleware/rate-limiter.middleware';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const JWT_SECRET = process.env.JWT_SECRET!;

const TEST_USER = {
  id: uuidv4(),
  email: 'testuser@example.com',
  tier: 'individual' as const,
};

function generateToken(
  payload: { sub: string; email: string; tier: string } = {
    sub: TEST_USER.id,
    email: TEST_USER.email,
    tier: TEST_USER.tier,
  },
): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
}

/** Standard auth + app-check headers for an authenticated request. */
function authHeaders(token?: string) {
  return {
    Authorization: `Bearer ${token ?? generateToken()}`,
    'x-firebase-appcheck': 'valid-token',
  };
}

// ---------------------------------------------------------------------------
// Mock data
// ---------------------------------------------------------------------------

const CHAT_ID = uuidv4();
const CHAT_ID_2 = uuidv4();

const NOW = new Date();

const MOCK_CHATS = [
  {
    id: CHAT_ID,
    userId: TEST_USER.id,
    title: 'First chat',
    lastMessageAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: CHAT_ID_2,
    userId: TEST_USER.id,
    title: 'Second chat',
    lastMessageAt: new Date(NOW.getTime() - 60_000),
    createdAt: new Date(NOW.getTime() - 120_000),
    updatedAt: new Date(NOW.getTime() - 60_000),
  },
];

const MOCK_MESSAGES = [
  {
    id: uuidv4(),
    chatId: CHAT_ID,
    role: 'USER' as const,
    content: 'Hello',
    metadata: null,
    createdAt: new Date(NOW.getTime() - 30_000),
  },
  {
    id: uuidv4(),
    chatId: CHAT_ID,
    role: 'ASSISTANT' as const,
    content: 'Hi there! How can I help you today?',
    metadata: null,
    createdAt: new Date(NOW.getTime() - 20_000),
  },
];

// ---------------------------------------------------------------------------
// Mock PrismaClient & PrismaDatabase
// ---------------------------------------------------------------------------

const mockPrismaClient = {
  chat: {
    findMany: jest.fn().mockResolvedValue(MOCK_CHATS),
    count: jest.fn().mockResolvedValue(MOCK_CHATS.length),
    findFirst: jest.fn().mockImplementation(({ where }: any) => {
      const found = MOCK_CHATS.find(
        (c) => c.id === where.id && c.userId === where.userId,
      );
      return Promise.resolve(found ?? null);
    }),
    findUnique: jest.fn().mockImplementation(({ where }: any) => {
      const found = MOCK_CHATS.find((c) => c.id === where.id);
      return Promise.resolve(found ?? null);
    }),
    create: jest.fn().mockImplementation(({ data }: any) =>
      Promise.resolve({
        id: uuidv4(),
        ...data,
        lastMessageAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ),
    update: jest.fn().mockResolvedValue(undefined),
  },
  message: {
    findMany: jest.fn().mockResolvedValue(MOCK_MESSAGES),
    count: jest.fn().mockResolvedValue(MOCK_MESSAGES.length),
    create: jest.fn().mockImplementation(({ data }: any) =>
      Promise.resolve({
        id: uuidv4(),
        ...data,
        metadata: data.metadata ?? null,
        createdAt: new Date(),
      }),
    ),
  },
  $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
  $connect: jest.fn().mockResolvedValue(undefined),
  $disconnect: jest.fn().mockResolvedValue(undefined),
  $on: jest.fn(),
};

/**
 * A lightweight mock that replaces PrismaDatabase in the DI container.
 * It exposes the same public API (getClient, connect, disconnect, healthCheck)
 * without requiring a real Prisma client or database connection.
 */
class MockPrismaDatabase {
  getClient() {
    return mockPrismaClient as any;
  }
  async connect() {}
  async disconnect() {}
  async healthCheck() {
    return true;
  }
}

// ---------------------------------------------------------------------------
// Mock AI provider (prevents real OpenAI calls during completion tests)
// ---------------------------------------------------------------------------

class MockAIProvider {
  getModel() {
    // Return an object that satisfies the LanguageModel shape at runtime.
    // The actual AI call is intercepted by mocking the 'ai' module below.
    return {} as any;
  }
  getTools() {
    return {};
  }
}

// Mock the 'ai' module so that generateText resolves immediately.
jest.mock('ai', () => ({
  ...jest.requireActual('ai'),
  generateText: jest.fn().mockResolvedValue({
    text: 'Mocked AI response',
    usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
    toolCalls: [],
  }),
  streamText: jest.fn(),
  stepCountIs: jest.fn().mockReturnValue(() => false),
  jsonSchema: jest.fn().mockReturnValue({}),
}));

// Mock the @ai-sdk/openai module so that the OpenAIProvider constructor does not fail.
jest.mock('@ai-sdk/openai', () => ({
  openai: jest.fn().mockReturnValue({}),
}));

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

let app: Express;

beforeAll(() => {
  // Reset the DI container so each test run starts clean.
  container.clearInstances();

  // Register all real dependencies first (logger, config, repos, services, strategies, etc.)
  registerDependencies();

  // Override infrastructure that requires external systems with mocks.
  container.registerInstance(DI_TOKENS.Database, new MockPrismaDatabase() as any);
  container.registerInstance(DI_TOKENS.AIProvider, new MockAIProvider() as any);

  app = createApp();
});

beforeEach(() => {
  // Clear rate-limit state between tests to avoid cross-test interference.
  clearRateLimitStore();

  // Reset call counters but keep default implementations.
  jest.clearAllMocks();

  // Re-apply default mock implementations that were cleared.
  mockPrismaClient.chat.findMany.mockResolvedValue(MOCK_CHATS);
  mockPrismaClient.chat.count.mockResolvedValue(MOCK_CHATS.length);
  mockPrismaClient.chat.findFirst.mockImplementation(({ where }: any) => {
    const found = MOCK_CHATS.find(
      (c) => c.id === where.id && c.userId === where.userId,
    );
    return Promise.resolve(found ?? null);
  });
  mockPrismaClient.chat.findUnique.mockImplementation(({ where }: any) => {
    const found = MOCK_CHATS.find((c) => c.id === where.id);
    return Promise.resolve(found ?? null);
  });
  mockPrismaClient.chat.create.mockImplementation(({ data }: any) =>
    Promise.resolve({
      id: uuidv4(),
      ...data,
      lastMessageAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  );
  mockPrismaClient.chat.update.mockResolvedValue(undefined);
  mockPrismaClient.message.findMany.mockResolvedValue(MOCK_MESSAGES);
  mockPrismaClient.message.count.mockResolvedValue(MOCK_MESSAGES.length);
  mockPrismaClient.message.create.mockImplementation(({ data }: any) =>
    Promise.resolve({
      id: uuidv4(),
      ...data,
      metadata: data.metadata ?? null,
      createdAt: new Date(),
    }),
  );
  mockPrismaClient.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
});

afterAll(() => {
  // Clean up the DI container to release singletons and allow Jest to exit cleanly.
  container.clearInstances();
  jest.restoreAllMocks();
});

// =========================================================================
// 1. Health Check
// =========================================================================

describe('GET /health', () => {
  it('returns 200 with status info when database is healthy', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      status: 'healthy',
      database: 'connected',
    });
    expect(res.body.data.uptime).toEqual(expect.any(Number));
    expect(res.body.data.timestamp).toBeDefined();
    expect(res.body.timestamp).toBeDefined();
  });

  it('returns 503 when database health check fails', async () => {
    // Temporarily make the mock database report unhealthy.
    const dbInstance = container.resolve<any>(DI_TOKENS.Database);
    const originalHealthCheck = dbInstance.healthCheck;
    dbInstance.healthCheck = async () => false;

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('unhealthy');
    expect(res.body.data.database).toBe('disconnected');

    // Restore.
    dbInstance.healthCheck = originalHealthCheck;
  });
});

// =========================================================================
// 2. Chat List Endpoint  (GET /api/chats)
// =========================================================================

describe('GET /api/chats', () => {
  it('returns 401 without Authorization header', async () => {
    const res = await request(app)
      .get('/api/chats')
      .set('x-firebase-appcheck', 'valid-token');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toMatch(/Authorization/i);
  });

  it('returns 401 without x-firebase-appcheck header', async () => {
    const res = await request(app)
      .get('/api/chats')
      .set('Authorization', `Bearer ${generateToken()}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toMatch(/App Check/i);
  });

  it('returns 401 with invalid app-check token', async () => {
    const res = await request(app)
      .get('/api/chats')
      .set('Authorization', `Bearer ${generateToken()}`)
      .set('x-firebase-appcheck', 'invalid');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 401 with an expired / malformed JWT', async () => {
    const res = await request(app)
      .get('/api/chats')
      .set('x-firebase-appcheck', 'valid-token')
      .set('Authorization', 'Bearer this-is-not-a-valid-jwt');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns paginated results with valid auth', async () => {
    const res = await request(app).get('/api/chats').set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.items).toHaveLength(MOCK_CHATS.length);
    expect(res.body.data.items[0]).toMatchObject({
      id: CHAT_ID,
      title: 'First chat',
    });
  });

  it('returns proper pagination metadata', async () => {
    const res = await request(app).get('/api/chats').set(authHeaders());

    expect(res.status).toBe(200);
    const { pagination } = res.body.data;
    expect(pagination).toBeDefined();
    expect(pagination.page).toBe(1);
    expect(pagination.limit).toEqual(expect.any(Number));
    expect(pagination.total).toBe(MOCK_CHATS.length);
    expect(pagination.totalPages).toEqual(expect.any(Number));
    expect(typeof pagination.hasNext).toBe('boolean');
    expect(typeof pagination.hasPrevious).toBe('boolean');
  });

  it('respects PAGINATION_LIMIT feature flag', async () => {
    // The FF_PAGINATION_LIMIT is set to 20 in env. If the client requests a
    // higher limit the service should cap it at the flag value.
    const res = await request(app)
      .get('/api/chats?limit=50')
      .set(authHeaders());

    expect(res.status).toBe(200);

    // The repository should have been called with a limit capped at 20.
    expect(mockPrismaClient.chat.findMany).toHaveBeenCalled();
    const callArgs = mockPrismaClient.chat.findMany.mock.calls[0][0];
    expect(callArgs.take).toBeLessThanOrEqual(20);
  });

  it('passes page and limit query params to repository', async () => {
    const res = await request(app)
      .get('/api/chats?page=2&limit=10')
      .set(authHeaders());

    expect(res.status).toBe(200);

    const callArgs = mockPrismaClient.chat.findMany.mock.calls[0][0];
    // page=2 with limit=10 => skip=10
    expect(callArgs.skip).toBe(10);
    expect(callArgs.take).toBe(10);
  });
});

// =========================================================================
// 3. Chat History Endpoint  (GET /api/chats/:chatId/history)
// =========================================================================

describe('GET /api/chats/:chatId/history', () => {
  it('returns 401 without auth', async () => {
    const res = await request(app).get(`/api/chats/${CHAT_ID}/history`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 for non-existent chat', async () => {
    const nonExistentId = uuidv4();
    const res = await request(app)
      .get(`/api/chats/${nonExistentId}/history`)
      .set(authHeaders());

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toMatch(/not found/i);
  });

  it('returns 422 for invalid chatId format (not UUID)', async () => {
    const res = await request(app)
      .get('/api/chats/not-a-uuid/history')
      .set(authHeaders());

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('returns messages for a valid chat (full history)', async () => {
    const res = await request(app)
      .get(`/api/chats/${CHAT_ID}/history`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.messages).toBeDefined();
    expect(Array.isArray(res.body.data.messages)).toBe(true);
    expect(res.body.data.messages).toHaveLength(MOCK_MESSAGES.length);
    expect(res.body.data.truncated).toBe(false);
    expect(res.body.data.total).toBe(MOCK_MESSAGES.length);
  });

  it('returns truncated result when CHAT_HISTORY_ENABLED=false', async () => {
    // Temporarily flip the feature flag.
    const featureFlagService = container.resolve<any>(DI_TOKENS.FeatureFlagService);
    const originalGetValue = featureFlagService.getValue.bind(featureFlagService);

    featureFlagService.getValue = jest.fn().mockImplementation((flag: string) => {
      if (flag === 'CHAT_HISTORY_ENABLED') return false;
      return originalGetValue(flag);
    });

    // Simulate having more messages than the truncation limit.
    const totalMessages = 25;
    const truncatedMessages = MOCK_MESSAGES.slice(0, 2); // the truncated strategy returns a subset
    mockPrismaClient.message.findMany.mockResolvedValue(truncatedMessages);
    mockPrismaClient.message.count.mockResolvedValue(totalMessages);

    const res = await request(app)
      .get(`/api/chats/${CHAT_ID}/history`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.truncated).toBe(true);
    expect(res.body.data.total).toBe(totalMessages);

    // Restore.
    featureFlagService.getValue = originalGetValue;
  });
});

// =========================================================================
// 4. Completion Endpoint  (POST /api/chats/:chatId/completion)
// =========================================================================

describe('POST /api/chats/:chatId/completion', () => {
  it('returns 401 without auth', async () => {
    const res = await request(app)
      .post(`/api/chats/${CHAT_ID}/completion`)
      .send({ message: 'Hello' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 for non-existent chat', async () => {
    const nonExistentId = uuidv4();
    const res = await request(app)
      .post(`/api/chats/${nonExistentId}/completion`)
      .set(authHeaders())
      .send({ message: 'Hello' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toMatch(/not found/i);
  });

  it('returns 422 when message body is missing', async () => {
    const res = await request(app)
      .post(`/api/chats/${CHAT_ID}/completion`)
      .set(authHeaders())
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('returns 422 when message is empty string', async () => {
    const res = await request(app)
      .post(`/api/chats/${CHAT_ID}/completion`)
      .set(authHeaders())
      .send({ message: '' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('returns 422 for invalid chatId format (not UUID)', async () => {
    const res = await request(app)
      .post('/api/chats/not-a-uuid/completion')
      .set(authHeaders())
      .send({ message: 'Hello' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('returns a successful AI completion for a valid request', async () => {
    const res = await request(app)
      .post(`/api/chats/${CHAT_ID}/completion`)
      .set(authHeaders())
      .send({ message: 'Tell me a joke' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toBeDefined();
    expect(res.body.data.message.role).toBe('assistant');
    expect(res.body.data.message.content).toBe('Mocked AI response');
    expect(res.body.data.usage).toBeDefined();
  });

  it('saves the user message and assistant response to the database', async () => {
    await request(app)
      .post(`/api/chats/${CHAT_ID}/completion`)
      .set(authHeaders())
      .send({ message: 'Save me' });

    // The first create call should be the user message, the second the assistant message.
    expect(mockPrismaClient.message.create).toHaveBeenCalledTimes(2);

    const userMsgCall = mockPrismaClient.message.create.mock.calls[0][0].data;
    expect(userMsgCall.chatId).toBe(CHAT_ID);
    expect(userMsgCall.role).toBe('USER');
    expect(userMsgCall.content).toBe('Save me');

    const assistantMsgCall = mockPrismaClient.message.create.mock.calls[1][0].data;
    expect(assistantMsgCall.role).toBe('ASSISTANT');
    expect(assistantMsgCall.content).toBe('Mocked AI response');
  });
});

// =========================================================================
// 5. Feature Flags Admin Endpoints
// =========================================================================

describe('Admin Feature Flags', () => {
  describe('GET /admin/feature-flags', () => {
    it('returns all flags without requiring auth', async () => {
      const res = await request(app).get('/admin/feature-flags');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const flags = res.body.data;
      expect(flags).toHaveProperty('STREAMING_ENABLED');
      expect(flags).toHaveProperty('PAGINATION_LIMIT');
      expect(flags).toHaveProperty('AI_TOOLS_ENABLED');
      expect(flags).toHaveProperty('CHAT_HISTORY_ENABLED');
    });

    it('returns correct flag values based on environment', async () => {
      const res = await request(app).get('/admin/feature-flags');

      expect(res.body.data.STREAMING_ENABLED).toBe(false); // FF_STREAMING_ENABLED=false
      expect(res.body.data.PAGINATION_LIMIT).toBe(20); // FF_PAGINATION_LIMIT=20
      expect(res.body.data.AI_TOOLS_ENABLED).toBe(false); // FF_AI_TOOLS_ENABLED=false
      expect(res.body.data.CHAT_HISTORY_ENABLED).toBe(true); // FF_CHAT_HISTORY_ENABLED=true
    });
  });

  describe('POST /admin/feature-flags/reload', () => {
    it('reloads flags and returns the updated values', async () => {
      const res = await request(app).post('/admin/feature-flags/reload');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toMatch(/reloaded/i);
      expect(res.body.data.flags).toBeDefined();
      expect(res.body.data.flags).toHaveProperty('STREAMING_ENABLED');
      expect(res.body.data.flags).toHaveProperty('PAGINATION_LIMIT');
    });

    it('picks up environment variable changes on reload', async () => {
      // Change an env var and reload.
      const originalValue = process.env.FF_PAGINATION_LIMIT;
      process.env.FF_PAGINATION_LIMIT = '50';

      const reloadRes = await request(app).post('/admin/feature-flags/reload');
      expect(reloadRes.status).toBe(200);
      expect(reloadRes.body.data.flags.PAGINATION_LIMIT).toBe(50);

      // Verify GET also reflects the new value.
      const getRes = await request(app).get('/admin/feature-flags');
      expect(getRes.body.data.PAGINATION_LIMIT).toBe(50);

      // Restore.
      process.env.FF_PAGINATION_LIMIT = originalValue;
      await request(app).post('/admin/feature-flags/reload');
    });
  });
});
