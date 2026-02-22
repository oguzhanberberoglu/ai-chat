import { injectable, inject } from 'tsyringe';
import { Request, Response } from 'express';
import { IChatService } from './chat.service.interface';
import { ApiResponse } from '../../shared/utils/response.helper';
import { DI_TOKENS } from '../../container';

@injectable()
export class ChatController {
  constructor(
    @inject(DI_TOKENS.ChatService) private readonly chatService: IChatService,
  ) {}

  /**
   * GET /api/chats
   * List user's chats with pagination.
   */
  listChats = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const page = Number(req.query.page) || 1;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;

    const result = await this.chatService.listChats(userId, page, limit);
    res.json(ApiResponse.success(result));
  };

  /**
   * GET /api/chats/:chatId/history
   * Get message history for a specific chat.
   */
  getChatHistory = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const chatId = req.params.chatId as string;

    const result = await this.chatService.getChatHistory(userId, chatId);
    res.json(ApiResponse.success(result));
  };

  /**
   * POST /api/chats/:chatId/completion
   * AI completion endpoint - streams SSE or returns JSON based on feature flag.
   */
  handleCompletion = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const chatId = req.params.chatId as string;
    const { message } = req.body;

    await this.chatService.handleCompletion(userId, chatId, message, req, res);
  };
}
