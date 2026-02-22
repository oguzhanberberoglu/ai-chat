import 'reflect-metadata';
import { container } from 'tsyringe';

// DI Token constants
export const DI_TOKENS = {
  // Infrastructure
  Logger: 'ILogger',
  Database: 'IDatabaseClient',
  AIProvider: 'IAIProvider',
  EventEmitter: 'IEventEmitter',

  // Config
  AppConfig: 'AppConfig',
  FeatureFlagService: 'IFeatureFlagService',

  // Repositories
  ChatRepository: 'IChatRepository',
  MessageRepository: 'IMessageRepository',
  UserRepository: 'IUserRepository',

  // Services
  ChatService: 'IChatService',

  // Strategies
  StreamingStrategy: 'StreamingStrategy',
  JsonResponseStrategy: 'JsonResponseStrategy',
  FullHistoryStrategy: 'FullHistoryStrategy',
  TruncatedHistoryStrategy: 'TruncatedHistoryStrategy',
} as const;

// Lazy registration function - called from main.ts after imports
export function registerDependencies(): void {
  // Infrastructure
  const { WinstonLogger } = require('./infrastructure/logger/winston.logger');
  const { PrismaDatabase } = require('./infrastructure/database/prisma.client');
  const { OpenAIProvider } = require('./infrastructure/ai/openai.provider');
  const { TypedEventEmitter } = require('./infrastructure/events/event-emitter');

  // Config
  const { AppConfig } = require('./config/app.config');

  // Feature Flags
  const { FeatureFlagService } = require('./features/feature-flag.service');

  // Repositories
  const { ChatRepository } = require('./domain/chat/chat.repository');
  const { MessageRepository } = require('./domain/message/message.repository');
  const { UserRepository } = require('./domain/user/user.repository');

  // Services
  const { ChatService } = require('./domain/chat/chat.service');

  // Strategies
  const { StreamingStrategy } = require('./features/strategies/streaming.strategy');
  const { JsonResponseStrategy } = require('./features/strategies/json-response.strategy');
  const { FullHistoryStrategy } = require('./features/strategies/full-history.strategy');
  const { TruncatedHistoryStrategy } = require('./features/strategies/truncated-history.strategy');

  // Singleton registrations
  container.registerSingleton(DI_TOKENS.Logger, WinstonLogger);
  container.registerSingleton(DI_TOKENS.Database, PrismaDatabase);
  container.registerSingleton(DI_TOKENS.AppConfig, AppConfig);
  container.registerSingleton(DI_TOKENS.FeatureFlagService, FeatureFlagService);
  container.registerSingleton(DI_TOKENS.EventEmitter, TypedEventEmitter);
  container.registerSingleton(DI_TOKENS.AIProvider, OpenAIProvider);

  // Repository registrations
  container.register(DI_TOKENS.ChatRepository, { useClass: ChatRepository });
  container.register(DI_TOKENS.MessageRepository, { useClass: MessageRepository });
  container.register(DI_TOKENS.UserRepository, { useClass: UserRepository });

  // Service registrations
  container.register(DI_TOKENS.ChatService, { useClass: ChatService });

  // Strategy registrations
  container.register(DI_TOKENS.StreamingStrategy, { useClass: StreamingStrategy });
  container.register(DI_TOKENS.JsonResponseStrategy, { useClass: JsonResponseStrategy });
  container.register(DI_TOKENS.FullHistoryStrategy, { useClass: FullHistoryStrategy });
  container.register(DI_TOKENS.TruncatedHistoryStrategy, { useClass: TruncatedHistoryStrategy });
}

export { container };
