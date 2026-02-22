import { injectable, inject } from 'tsyringe';
import { Request, Response } from 'express';
import { IChatService } from './chat.service.interface';
import { IChatRepository } from './chat.repository.interface';
import { IMessageRepository } from '../message/message.repository.interface';
import { IFeatureFlagService } from '../../features/feature-flag.interface';
import { ICompletionStrategy, IHistoryStrategy } from '../../features/strategies/strategy.interface';
import { ILogger } from '../../infrastructure/logger/logger.interface';
import { Chat } from './chat.entity';
import { PaginatedResult } from '../../shared/types/pagination.types';
import { MessageHistoryResult } from '../message/message.entity';
import { NotFoundError } from '../../shared/errors';
import { DI_TOKENS } from '../../container';

@injectable()
export class ChatService implements IChatService {
  constructor(
    @inject(DI_TOKENS.ChatRepository) private readonly chatRepo: IChatRepository,
    @inject(DI_TOKENS.MessageRepository) private readonly messageRepo: IMessageRepository,
    @inject(DI_TOKENS.FeatureFlagService) private readonly featureFlags: IFeatureFlagService,
    @inject(DI_TOKENS.StreamingStrategy) private readonly streamingStrategy: ICompletionStrategy,
    @inject(DI_TOKENS.JsonResponseStrategy) private readonly jsonStrategy: ICompletionStrategy,
    @inject(DI_TOKENS.FullHistoryStrategy) private readonly fullHistoryStrategy: IHistoryStrategy,
    @inject(DI_TOKENS.TruncatedHistoryStrategy) private readonly truncatedHistoryStrategy: IHistoryStrategy,
    @inject(DI_TOKENS.Logger) private readonly logger: ILogger,
  ) {}

  async listChats(userId: string, page: number, limit?: number): Promise<PaginatedResult<Chat>> {
    const paginationLimit = this.featureFlags.getValue<number>('PAGINATION_LIMIT');
    const effectiveLimit = Math.min(limit ?? paginationLimit, paginationLimit);

    this.logger.debug('Listing chats', { userId, page, effectiveLimit, paginationLimit });

    return this.chatRepo.findByUserId(userId, { page, limit: effectiveLimit });
  }

  async getChatHistory(userId: string, chatId: string): Promise<MessageHistoryResult> {
    const chat = await this.chatRepo.findByIdAndUserId(chatId, userId);
    if (!chat) {
      throw new NotFoundError('Chat not found');
    }

    const historyEnabled = this.featureFlags.getValue<boolean>('CHAT_HISTORY_ENABLED');

    // Strategy pattern: select strategy based on feature flag
    const strategy = historyEnabled ? this.fullHistoryStrategy : this.truncatedHistoryStrategy;

    this.logger.debug('Getting chat history', {
      chatId,
      strategy: historyEnabled ? 'full' : 'truncated',
    });

    return strategy.getHistory(chatId);
  }

  async handleCompletion(
    userId: string,
    chatId: string,
    message: string,
    req: Request,
    res: Response,
  ): Promise<void> {
    const chat = await this.chatRepo.findByIdAndUserId(chatId, userId);
    if (!chat) {
      throw new NotFoundError('Chat not found');
    }

    // Save user message
    await this.messageRepo.create({ chatId, role: 'USER', content: message });

    // Update chat's last message timestamp
    await this.chatRepo.updateLastMessageAt(chatId);

    // Strategy pattern: select completion strategy based on feature flag
    const streamingEnabled = this.featureFlags.getValue<boolean>('STREAMING_ENABLED');
    const strategy = streamingEnabled ? this.streamingStrategy : this.jsonStrategy;

    this.logger.debug('Handling completion', {
      chatId,
      strategy: streamingEnabled ? 'streaming' : 'json',
      toolsEnabled: this.featureFlags.isEnabled('AI_TOOLS_ENABLED'),
    });

    await strategy.execute({ chatId, message, userId, req, res });
  }
}
