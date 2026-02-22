import 'reflect-metadata';
import { mock, MockProxy } from 'jest-mock-extended';
import { Request, Response } from 'express';
import { ChatService } from '../../../domain/chat/chat.service';
import { IChatRepository } from '../../../domain/chat/chat.repository.interface';
import { IMessageRepository } from '../../../domain/message/message.repository.interface';
import { IFeatureFlagService } from '../../../features/feature-flag.interface';
import { ICompletionStrategy, IHistoryStrategy } from '../../../features/strategies/strategy.interface';
import { ILogger } from '../../../infrastructure/logger/logger.interface';
import { Chat } from '../../../domain/chat/chat.entity';
import { PaginatedResult } from '../../../shared/types/pagination.types';
import { NotFoundError } from '../../../shared/errors';

describe('ChatService', () => {
  let chatRepo: MockProxy<IChatRepository>;
  let messageRepo: MockProxy<IMessageRepository>;
  let featureFlags: MockProxy<IFeatureFlagService>;
  let streamingStrategy: MockProxy<ICompletionStrategy>;
  let jsonStrategy: MockProxy<ICompletionStrategy>;
  let fullHistoryStrategy: MockProxy<IHistoryStrategy>;
  let truncatedHistoryStrategy: MockProxy<IHistoryStrategy>;
  let logger: MockProxy<ILogger>;
  let service: ChatService;

  const userId = 'user-123';
  const chatId = 'chat-456';

  const mockChat: Chat = {
    id: chatId,
    userId,
    title: 'Test Chat',
    lastMessageAt: new Date('2025-01-01'),
    createdAt: new Date('2025-01-01'),
    updatedAt: new Date('2025-01-01'),
  };

  const mockPaginatedResult: PaginatedResult<Chat> = {
    items: [mockChat],
    pagination: {
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
      hasNext: false,
      hasPrevious: false,
    },
  };

  beforeEach(() => {
    chatRepo = mock<IChatRepository>();
    messageRepo = mock<IMessageRepository>();
    featureFlags = mock<IFeatureFlagService>();
    streamingStrategy = mock<ICompletionStrategy>();
    jsonStrategy = mock<ICompletionStrategy>();
    fullHistoryStrategy = mock<IHistoryStrategy>();
    truncatedHistoryStrategy = mock<IHistoryStrategy>();
    logger = mock<ILogger>();

    // Construct service directly without tsyringe
    service = new (ChatService as any)(
      chatRepo,
      messageRepo,
      featureFlags,
      streamingStrategy,
      jsonStrategy,
      fullHistoryStrategy,
      truncatedHistoryStrategy,
      logger,
    );
  });

  describe('listChats', () => {
    it('should use PAGINATION_LIMIT from feature flags', async () => {
      featureFlags.getValue.calledWith('PAGINATION_LIMIT').mockReturnValue(20);
      chatRepo.findByUserId.mockResolvedValue(mockPaginatedResult);

      await service.listChats(userId, 1);

      expect(featureFlags.getValue).toHaveBeenCalledWith('PAGINATION_LIMIT');
      expect(chatRepo.findByUserId).toHaveBeenCalledWith(userId, { page: 1, limit: 20 });
    });

    it('should cap user-requested limit to PAGINATION_LIMIT', async () => {
      featureFlags.getValue.calledWith('PAGINATION_LIMIT').mockReturnValue(20);
      chatRepo.findByUserId.mockResolvedValue(mockPaginatedResult);

      // User requests 50, but PAGINATION_LIMIT is 20, so effective limit = 20
      await service.listChats(userId, 1, 50);

      expect(chatRepo.findByUserId).toHaveBeenCalledWith(userId, { page: 1, limit: 20 });
    });

    it('should use user-requested limit when lower than PAGINATION_LIMIT', async () => {
      featureFlags.getValue.calledWith('PAGINATION_LIMIT').mockReturnValue(20);
      chatRepo.findByUserId.mockResolvedValue(mockPaginatedResult);

      // User requests 10, which is lower than 20, so effective limit = 10
      await service.listChats(userId, 1, 10);

      expect(chatRepo.findByUserId).toHaveBeenCalledWith(userId, { page: 1, limit: 10 });
    });

    it('should use PAGINATION_LIMIT as default when no limit is provided', async () => {
      featureFlags.getValue.calledWith('PAGINATION_LIMIT').mockReturnValue(30);
      chatRepo.findByUserId.mockResolvedValue(mockPaginatedResult);

      await service.listChats(userId, 1);

      // When limit is undefined: Math.min(undefined ?? 30, 30) = Math.min(30, 30) = 30
      expect(chatRepo.findByUserId).toHaveBeenCalledWith(userId, { page: 1, limit: 30 });
    });

    it('should pass page number correctly', async () => {
      featureFlags.getValue.calledWith('PAGINATION_LIMIT').mockReturnValue(20);
      chatRepo.findByUserId.mockResolvedValue(mockPaginatedResult);

      await service.listChats(userId, 3);

      expect(chatRepo.findByUserId).toHaveBeenCalledWith(userId, { page: 3, limit: 20 });
    });

    it('should return the paginated result from the repository', async () => {
      featureFlags.getValue.calledWith('PAGINATION_LIMIT').mockReturnValue(20);
      chatRepo.findByUserId.mockResolvedValue(mockPaginatedResult);

      const result = await service.listChats(userId, 1);

      expect(result).toEqual(mockPaginatedResult);
    });
  });

  describe('getChatHistory', () => {
    it('should use FullHistoryStrategy when CHAT_HISTORY_ENABLED=true', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      featureFlags.getValue.calledWith('CHAT_HISTORY_ENABLED').mockReturnValue(true);
      const historyResult = { messages: [], truncated: false, total: 0 };
      fullHistoryStrategy.getHistory.mockResolvedValue(historyResult);

      const result = await service.getChatHistory(userId, chatId);

      expect(fullHistoryStrategy.getHistory).toHaveBeenCalledWith(chatId);
      expect(truncatedHistoryStrategy.getHistory).not.toHaveBeenCalled();
      expect(result).toEqual(historyResult);
    });

    it('should use TruncatedHistoryStrategy when CHAT_HISTORY_ENABLED=false', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      featureFlags.getValue.calledWith('CHAT_HISTORY_ENABLED').mockReturnValue(false);
      const historyResult = { messages: [], truncated: true, total: 50 };
      truncatedHistoryStrategy.getHistory.mockResolvedValue(historyResult);

      const result = await service.getChatHistory(userId, chatId);

      expect(truncatedHistoryStrategy.getHistory).toHaveBeenCalledWith(chatId);
      expect(fullHistoryStrategy.getHistory).not.toHaveBeenCalled();
      expect(result).toEqual(historyResult);
    });

    it('should throw NotFoundError for non-existent chat', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(null);

      await expect(service.getChatHistory(userId, 'non-existent-chat')).rejects.toThrow(NotFoundError);
      await expect(service.getChatHistory(userId, 'non-existent-chat')).rejects.toThrow('Chat not found');
    });

    it('should verify chat belongs to user via findByIdAndUserId', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      featureFlags.getValue.calledWith('CHAT_HISTORY_ENABLED').mockReturnValue(true);
      fullHistoryStrategy.getHistory.mockResolvedValue({ messages: [], truncated: false, total: 0 });

      await service.getChatHistory(userId, chatId);

      expect(chatRepo.findByIdAndUserId).toHaveBeenCalledWith(chatId, userId);
    });

    it('should not call history strategy when chat not found', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(null);

      await expect(service.getChatHistory(userId, chatId)).rejects.toThrow(NotFoundError);

      expect(fullHistoryStrategy.getHistory).not.toHaveBeenCalled();
      expect(truncatedHistoryStrategy.getHistory).not.toHaveBeenCalled();
    });
  });

  describe('handleCompletion', () => {
    let mockReq: MockProxy<Request>;
    let mockRes: MockProxy<Response>;

    beforeEach(() => {
      mockReq = mock<Request>();
      mockRes = mock<Response>();
    });

    it('should use StreamingStrategy when STREAMING_ENABLED=true', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      messageRepo.create.mockResolvedValue({
        id: 'msg-1',
        chatId,
        role: 'USER',
        content: 'Hello',
        metadata: null,
        createdAt: new Date(),
      });
      chatRepo.updateLastMessageAt.mockResolvedValue();
      featureFlags.getValue.calledWith('STREAMING_ENABLED').mockReturnValue(true);
      featureFlags.isEnabled.calledWith('AI_TOOLS_ENABLED').mockReturnValue(false);
      streamingStrategy.execute.mockResolvedValue();

      await service.handleCompletion(userId, chatId, 'Hello', mockReq, mockRes);

      expect(streamingStrategy.execute).toHaveBeenCalledWith({
        chatId,
        message: 'Hello',
        userId,
        req: mockReq,
        res: mockRes,
      });
      expect(jsonStrategy.execute).not.toHaveBeenCalled();
    });

    it('should use JsonResponseStrategy when STREAMING_ENABLED=false', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      messageRepo.create.mockResolvedValue({
        id: 'msg-1',
        chatId,
        role: 'USER',
        content: 'Hello',
        metadata: null,
        createdAt: new Date(),
      });
      chatRepo.updateLastMessageAt.mockResolvedValue();
      featureFlags.getValue.calledWith('STREAMING_ENABLED').mockReturnValue(false);
      featureFlags.isEnabled.calledWith('AI_TOOLS_ENABLED').mockReturnValue(false);
      jsonStrategy.execute.mockResolvedValue();

      await service.handleCompletion(userId, chatId, 'Hello', mockReq, mockRes);

      expect(jsonStrategy.execute).toHaveBeenCalledWith({
        chatId,
        message: 'Hello',
        userId,
        req: mockReq,
        res: mockRes,
      });
      expect(streamingStrategy.execute).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError for non-existent chat', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(null);

      await expect(
        service.handleCompletion(userId, 'non-existent', 'Hello', mockReq, mockRes),
      ).rejects.toThrow(NotFoundError);
      await expect(
        service.handleCompletion(userId, 'non-existent', 'Hello', mockReq, mockRes),
      ).rejects.toThrow('Chat not found');
    });

    it('should save user message before calling strategy', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      messageRepo.create.mockResolvedValue({
        id: 'msg-1',
        chatId,
        role: 'USER',
        content: 'Test message',
        metadata: null,
        createdAt: new Date(),
      });
      chatRepo.updateLastMessageAt.mockResolvedValue();
      featureFlags.getValue.calledWith('STREAMING_ENABLED').mockReturnValue(true);
      featureFlags.isEnabled.calledWith('AI_TOOLS_ENABLED').mockReturnValue(false);
      streamingStrategy.execute.mockResolvedValue();

      await service.handleCompletion(userId, chatId, 'Test message', mockReq, mockRes);

      // Verify user message was saved
      expect(messageRepo.create).toHaveBeenCalledWith({
        chatId,
        role: 'USER',
        content: 'Test message',
      });

      // Verify order: create message -> update timestamp -> execute strategy
      const createOrder = messageRepo.create.mock.invocationCallOrder[0];
      const updateOrder = chatRepo.updateLastMessageAt.mock.invocationCallOrder[0];
      const strategyOrder = streamingStrategy.execute.mock.invocationCallOrder[0];

      expect(createOrder).toBeLessThan(updateOrder);
      expect(updateOrder).toBeLessThan(strategyOrder);
    });

    it('should update chat last message timestamp', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      messageRepo.create.mockResolvedValue({
        id: 'msg-1',
        chatId,
        role: 'USER',
        content: 'Hello',
        metadata: null,
        createdAt: new Date(),
      });
      chatRepo.updateLastMessageAt.mockResolvedValue();
      featureFlags.getValue.calledWith('STREAMING_ENABLED').mockReturnValue(true);
      featureFlags.isEnabled.calledWith('AI_TOOLS_ENABLED').mockReturnValue(false);
      streamingStrategy.execute.mockResolvedValue();

      await service.handleCompletion(userId, chatId, 'Hello', mockReq, mockRes);

      expect(chatRepo.updateLastMessageAt).toHaveBeenCalledWith(chatId);
    });

    it('should not save message or call strategy when chat not found', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(null);

      await expect(
        service.handleCompletion(userId, chatId, 'Hello', mockReq, mockRes),
      ).rejects.toThrow(NotFoundError);

      expect(messageRepo.create).not.toHaveBeenCalled();
      expect(streamingStrategy.execute).not.toHaveBeenCalled();
      expect(jsonStrategy.execute).not.toHaveBeenCalled();
    });

    it('should verify chat belongs to user', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      messageRepo.create.mockResolvedValue({
        id: 'msg-1',
        chatId,
        role: 'USER',
        content: 'Hello',
        metadata: null,
        createdAt: new Date(),
      });
      chatRepo.updateLastMessageAt.mockResolvedValue();
      featureFlags.getValue.calledWith('STREAMING_ENABLED').mockReturnValue(true);
      featureFlags.isEnabled.calledWith('AI_TOOLS_ENABLED').mockReturnValue(false);
      streamingStrategy.execute.mockResolvedValue();

      await service.handleCompletion(userId, chatId, 'Hello', mockReq, mockRes);

      expect(chatRepo.findByIdAndUserId).toHaveBeenCalledWith(chatId, userId);
    });

    it('should pass the correct completion context to the strategy', async () => {
      chatRepo.findByIdAndUserId.mockResolvedValue(mockChat);
      messageRepo.create.mockResolvedValue({
        id: 'msg-1',
        chatId,
        role: 'USER',
        content: 'What is AI?',
        metadata: null,
        createdAt: new Date(),
      });
      chatRepo.updateLastMessageAt.mockResolvedValue();
      featureFlags.getValue.calledWith('STREAMING_ENABLED').mockReturnValue(false);
      featureFlags.isEnabled.calledWith('AI_TOOLS_ENABLED').mockReturnValue(false);
      jsonStrategy.execute.mockResolvedValue();

      await service.handleCompletion(userId, chatId, 'What is AI?', mockReq, mockRes);

      expect(jsonStrategy.execute).toHaveBeenCalledWith({
        chatId,
        message: 'What is AI?',
        userId,
        req: mockReq,
        res: mockRes,
      });
    });
  });
});
