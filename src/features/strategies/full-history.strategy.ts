import { injectable, inject } from 'tsyringe';
import { IHistoryStrategy } from './strategy.interface';
import { IMessageRepository } from '../../domain/message/message.repository.interface';
import { MessageHistoryResult } from '../../domain/message/message.entity';
import { DI_TOKENS } from '../../container';

@injectable()
export class FullHistoryStrategy implements IHistoryStrategy {
  constructor(
    @inject(DI_TOKENS.MessageRepository) private readonly messageRepo: IMessageRepository,
  ) {}

  async getHistory(chatId: string): Promise<MessageHistoryResult> {
    const messages = await this.messageRepo.findByChatId(chatId);
    return {
      messages,
      truncated: false,
      total: messages.length,
    };
  }
}
