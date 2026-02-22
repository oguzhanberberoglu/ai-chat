import { injectable, inject } from 'tsyringe';
import { IHistoryStrategy } from './strategy.interface';
import { IMessageRepository } from '../../domain/message/message.repository.interface';
import { MessageHistoryResult } from '../../domain/message/message.entity';
import { APP_CONSTANTS } from '../../config/constants';
import { DI_TOKENS } from '../../container';

@injectable()
export class TruncatedHistoryStrategy implements IHistoryStrategy {
  constructor(
    @inject(DI_TOKENS.MessageRepository) private readonly messageRepo: IMessageRepository,
  ) {}

  async getHistory(chatId: string): Promise<MessageHistoryResult> {
    const limit = APP_CONSTANTS.TRUNCATED_HISTORY_LIMIT;

    const [messages, total] = await Promise.all([
      this.messageRepo.findByChatId(chatId, limit),
      this.messageRepo.countByChatId(chatId),
    ]);

    return {
      messages,
      truncated: total > limit,
      total,
    };
  }
}
