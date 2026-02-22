import { Router } from 'express';
import { container } from 'tsyringe';
import { ChatController } from './chat.controller';
import { validateRequest } from '../../middleware/request-validation.middleware';
import { rateLimiter } from '../../middleware/rate-limiter.middleware';
import { listChatsSchema, chatHistorySchema, completionSchema } from '../../shared/validators/chat.validators';
import { asyncHandler } from '../../shared/utils/async-handler';
import { APP_CONSTANTS } from '../../config/constants';

export function createChatRoutes(): Router {
  const router = Router();
  const controller = container.resolve(ChatController);

  // GET /api/chats - List user's chats
  router.get(
    '/chats',
    rateLimiter(APP_CONSTANTS.RATE_LIMIT.CHAT_LIST),
    validateRequest({ query: listChatsSchema.query }),
    asyncHandler(controller.listChats),
  );

  // GET /api/chats/:chatId/history - Get message history
  router.get(
    '/chats/:chatId/history',
    rateLimiter(APP_CONSTANTS.RATE_LIMIT.CHAT_HISTORY),
    validateRequest({ params: chatHistorySchema.params }),
    asyncHandler(controller.getChatHistory),
  );

  // POST /api/chats/:chatId/completion - AI completion
  router.post(
    '/chats/:chatId/completion',
    rateLimiter(APP_CONSTANTS.RATE_LIMIT.COMPLETION),
    validateRequest({
      params: completionSchema.params,
      body: completionSchema.body,
    }),
    asyncHandler(controller.handleCompletion),
  );

  return router;
}
