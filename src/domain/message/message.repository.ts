import { injectable, inject } from 'tsyringe';
import { IMessageRepository } from './message.repository.interface';
import { Message } from './message.entity';
import { PrismaDatabase } from '../../infrastructure/database/prisma.client';
import { DI_TOKENS } from '../../container';
import { Prisma } from '@prisma/client';

@injectable()
export class MessageRepository implements IMessageRepository {
  constructor(@inject(DI_TOKENS.Database) private readonly database: PrismaDatabase) {}

  async findByChatId(chatId: string, limit?: number): Promise<Message[]> {
    if (limit) {
      // Get last N messages: query in desc order, then reverse for chronological
      const messages = await this.database.getClient().message.findMany({
        where: { chatId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return messages.reverse();
    }

    return this.database.getClient().message.findMany({
      where: { chatId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async countByChatId(chatId: string): Promise<number> {
    return this.database.getClient().message.count({ where: { chatId } });
  }

  async create(data: {
    chatId: string;
    role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL';
    content: string;
    metadata?: unknown;
  }): Promise<Message> {
    return this.database.getClient().message.create({
      data: {
        chatId: data.chatId,
        role: data.role,
        content: data.content,
        metadata: data.metadata as Prisma.InputJsonValue,
      },
    });
  }
}
