import { Message } from './message.entity';

export interface IMessageRepository {
  findByChatId(chatId: string, limit?: number): Promise<Message[]>;
  countByChatId(chatId: string): Promise<number>;
  create(data: { chatId: string; role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL'; content: string; metadata?: unknown }): Promise<Message>;
}
