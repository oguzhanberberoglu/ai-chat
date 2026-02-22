import { Request, Response } from 'express';
import { Chat } from './chat.entity';
import { PaginatedResult } from '../../shared/types/pagination.types';
import { MessageHistoryResult } from '../message/message.entity';

export interface IChatService {
  listChats(userId: string, page: number, limit?: number): Promise<PaginatedResult<Chat>>;
  getChatHistory(userId: string, chatId: string): Promise<MessageHistoryResult>;
  handleCompletion(userId: string, chatId: string, message: string, req: Request, res: Response): Promise<void>;
}
