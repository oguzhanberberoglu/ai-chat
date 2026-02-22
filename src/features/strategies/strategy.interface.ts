import { Request, Response } from 'express';
import { MessageHistoryResult } from '../../domain/message/message.entity';

export interface CompletionContext {
  chatId: string;
  message: string;
  userId: string;
  req: Request;
  res: Response;
}

export interface ICompletionStrategy {
  execute(context: CompletionContext): Promise<void>;
}

export interface IHistoryStrategy {
  getHistory(chatId: string): Promise<MessageHistoryResult>;
}
