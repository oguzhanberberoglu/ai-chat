import { injectable, inject } from 'tsyringe';
import { IChatRepository } from './chat.repository.interface';
import { Chat } from './chat.entity';
import { PaginationParams, PaginatedResult } from '../../shared/types/pagination.types';
import { PrismaDatabase } from '../../infrastructure/database/prisma.client';
import { DI_TOKENS } from '../../container';

@injectable()
export class ChatRepository implements IChatRepository {
  constructor(@inject(DI_TOKENS.Database) private readonly database: PrismaDatabase) {}

  async findByUserId(userId: string, pagination: PaginationParams): Promise<PaginatedResult<Chat>> {
    const { page, limit } = pagination;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.database.getClient().chat.findMany({
        where: { userId },
        orderBy: { lastMessageAt: { sort: 'desc', nulls: 'last' } },
        skip,
        take: limit,
      }),
      this.database.getClient().chat.count({ where: { userId } }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrevious: page > 1,
      },
    };
  }

  async findById(chatId: string): Promise<Chat | null> {
    return this.database.getClient().chat.findUnique({ where: { id: chatId } });
  }

  async findByIdAndUserId(chatId: string, userId: string): Promise<Chat | null> {
    return this.database.getClient().chat.findFirst({
      where: { id: chatId, userId },
    });
  }

  async create(data: { userId: string; title: string }): Promise<Chat> {
    return this.database.getClient().chat.create({ data });
  }

  async updateLastMessageAt(chatId: string): Promise<void> {
    await this.database.getClient().chat.update({
      where: { id: chatId },
      data: { lastMessageAt: new Date() },
    });
  }
}
