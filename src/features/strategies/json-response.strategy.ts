import { injectable, inject } from 'tsyringe';
import { generateText, ModelMessage, stepCountIs } from 'ai';
import { ICompletionStrategy, CompletionContext } from './strategy.interface';
import { IAIProvider } from '../../infrastructure/ai/ai-provider.interface';
import { IMessageRepository } from '../../domain/message/message.repository.interface';
import { IFeatureFlagService } from '../feature-flag.interface';
import { ILogger } from '../../infrastructure/logger/logger.interface';
import { Message } from '../../domain/message/message.entity';
import { ApiResponse } from '../../shared/utils/response.helper';
import { DI_TOKENS } from '../../container';

@injectable()
export class JsonResponseStrategy implements ICompletionStrategy {
  constructor(
    @inject(DI_TOKENS.AIProvider) private readonly aiProvider: IAIProvider,
    @inject(DI_TOKENS.MessageRepository) private readonly messageRepo: IMessageRepository,
    @inject(DI_TOKENS.FeatureFlagService) private readonly featureFlags: IFeatureFlagService,
    @inject(DI_TOKENS.Logger) private readonly logger: ILogger,
  ) {}

  async execute(context: CompletionContext): Promise<void> {
    const { chatId, message, res } = context;

    const history = await this.messageRepo.findByChatId(chatId);
    const toolsEnabled = this.featureFlags.isEnabled('AI_TOOLS_ENABLED');

    try {
      const result = await generateText({
        model: this.aiProvider.getModel(),
        messages: this.buildMessages(history, message),
        tools: toolsEnabled ? this.aiProvider.getTools() : undefined,
        stopWhen: toolsEnabled ? stepCountIs(3) : stepCountIs(1),
      });

      // Save assistant message to DB
      await this.messageRepo.create({
        chatId,
        role: 'ASSISTANT',
        content: result.text,
        metadata: {
          usage: result.usage,
          toolCalls: result.toolCalls,
        },
      });

      res.json(
        ApiResponse.success({
          message: { role: 'assistant', content: result.text },
          usage: result.usage,
          toolCalls: result.toolCalls,
        }),
      );
    } catch (error) {
      this.logger.error('Completion error', error as Error, { chatId });
      throw error;
    }
  }

  private buildMessages(history: Message[], newMessage: string): ModelMessage[] {
    const messages: ModelMessage[] = history.map((m) => ({
      role: m.role.toLowerCase() as 'user' | 'assistant' | 'system',
      content: m.content,
    }));
    messages.push({ role: 'user', content: newMessage });
    return messages;
  }
}
