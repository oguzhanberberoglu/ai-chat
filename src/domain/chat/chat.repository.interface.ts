import { Chat } from './chat.entity';
import { PaginationParams, PaginatedResult } from '../../shared/types/pagination.types';

export interface IChatRepository {
  findByUserId(userId: string, pagination: PaginationParams): Promise<PaginatedResult<Chat>>;
  findById(chatId: string): Promise<Chat | null>;
  findByIdAndUserId(chatId: string, userId: string): Promise<Chat | null>;
  create(data: { userId: string; title: string }): Promise<Chat>;
  updateLastMessageAt(chatId: string): Promise<void>;
}
