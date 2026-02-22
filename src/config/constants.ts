export const APP_CONSTANTS = {
  APP_NAME: 'ai-chat-backend',
  API_PREFIX: '/api',
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
  MIN_PAGE_SIZE: 10,
  TRUNCATED_HISTORY_LIMIT: 10,
  MAX_MESSAGE_LENGTH: 10_000,
  SSE_KEEP_ALIVE_INTERVAL_MS: 15_000,
  RATE_LIMIT: {
    CHAT_LIST: { windowMs: 60_000, maxRequests: 30 },
    CHAT_HISTORY: { windowMs: 60_000, maxRequests: 30 },
    COMPLETION: { windowMs: 60_000, maxRequests: 10 },
  },
} as const;
