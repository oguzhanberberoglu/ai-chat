import { Router } from 'express';
import { container } from 'tsyringe';
import { ChatController } from './chat.controller';
import { validateRequest } from '../../middleware/request-validation.middleware';
import { rateLimiter } from '../../middleware/rate-limiter.middleware';
import { featureCheck } from '../../middleware/feature-check.middleware';
import { listChatsSchema, chatHistorySchema, completionSchema } from '../../shared/validators/chat.validators';
import { asyncHandler } from '../../shared/utils/async-handler';
import { APP_CONSTANTS } from '../../config/constants';

/**
 * Chat routes factory.
 * Each route applies its own middleware stack (rate limiting, validation,
 * feature checks) — as required by the case study for route-specific middleware.
 *
 * Feature flag behavior switching (streaming vs JSON, full vs truncated history)
 * is handled via the Strategy pattern inside ChatService rather than gating
 * access at the route level, keeping the "no messy if/else" requirement clean.
 */
export function createChatRoutes(): Router {
  const router = Router();
  const controller = container.resolve(ChatController);

  // GET /api/chats - List user's chats
  // PAGINATION_LIMIT flag controls max items (capped via Strategy in ChatService)
  router.get(
    '/chats',
    rateLimiter(APP_CONSTANTS.RATE_LIMIT.CHAT_LIST),
    featureCheck('PAGINATION_LIMIT'),
    validateRequest({ query: listChatsSchema.query }),
    asyncHandler(controller.listChats),
  );

  // GET /api/chats/:chatId/history - Get message history
  // CHAT_HISTORY_ENABLED flag selects strategy: FullHistory vs TruncatedHistory
  router.get(
    '/chats/:chatId/history',
    rateLimiter(APP_CONSTANTS.RATE_LIMIT.CHAT_HISTORY),
    featureCheck('CHAT_HISTORY_ENABLED'),
    validateRequest({ params: chatHistorySchema.params }),
    asyncHandler(controller.getChatHistory),
  );

  // POST /api/chats/:chatId/completion - AI completion
  // STREAMING_ENABLED flag selects strategy: SSE streaming vs JSON response
  // AI_TOOLS_ENABLED flag controls tool availability within strategies
  router.post(
    '/chats/:chatId/completion',
    rateLimiter(APP_CONSTANTS.RATE_LIMIT.COMPLETION),
    featureCheck('STREAMING_ENABLED', 'AI_TOOLS_ENABLED'),
    validateRequest({
      params: completionSchema.params,
      body: completionSchema.body,
    }),
    asyncHandler(controller.handleCompletion),
  );

  return router;
}
