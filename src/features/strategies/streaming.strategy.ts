import { injectable, inject } from 'tsyringe';
import { streamText, ModelMessage, stepCountIs } from 'ai';
import { Response } from 'express';
import { ICompletionStrategy, CompletionContext } from './strategy.interface';
import { IAIProvider } from '../../infrastructure/ai/ai-provider.interface';
import { IMessageRepository } from '../../domain/message/message.repository.interface';
import { IFeatureFlagService } from '../feature-flag.interface';
import { IEventEmitter } from '../../infrastructure/events/event-emitter.interface';
import { ILogger } from '../../infrastructure/logger/logger.interface';
import { Message } from '../../domain/message/message.entity';
import { DI_TOKENS } from '../../container';

@injectable()
export class StreamingStrategy implements ICompletionStrategy {
  constructor(
    @inject(DI_TOKENS.AIProvider) private readonly aiProvider: IAIProvider,
    @inject(DI_TOKENS.MessageRepository) private readonly messageRepo: IMessageRepository,
    @inject(DI_TOKENS.FeatureFlagService) private readonly featureFlags: IFeatureFlagService,
    @inject(DI_TOKENS.EventEmitter) private readonly events: IEventEmitter,
    @inject(DI_TOKENS.Logger) private readonly logger: ILogger,
  ) {}

  async execute(context: CompletionContext): Promise<void> {
    const { chatId, message, res } = context;

    // Get conversation history for context
    const history = await this.messageRepo.findByChatId(chatId);
    const toolsEnabled = this.featureFlags.isEnabled('AI_TOOLS_ENABLED');

    // Set SSE headers
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Emit thinking event
    this.sendSSEEvent(res, 'thinking', { status: 'processing' });
    this.events.emit('completion:thinking', { chatId });

    let fullText = '';

    try {
      const result = streamText({
        model: this.aiProvider.getModel(),
        messages: this.buildMessages(history, message),
        tools: toolsEnabled ? this.aiProvider.getTools() : undefined,
        stopWhen: toolsEnabled ? stepCountIs(3) : stepCountIs(1),
      });

      for await (const part of result.fullStream) {
        // Cast to any for property access since AI SDK v6 types vary
        const streamPart = part as Record<string, unknown>;

        switch (part.type) {
          case 'text-delta': {
            const text = (streamPart.text ?? streamPart.delta ?? '') as string;
            this.sendSSEEvent(res, 'text_delta', { content: text });
            fullText += text;
            break;
          }

          case 'tool-call': {
            const toolName = streamPart.toolName as string;
            const args = streamPart.input ?? streamPart.args;
            this.sendSSEEvent(res, 'tool_execution', { toolName, args });
            this.events.emit('completion:tool_execution', { chatId, toolName });
            break;
          }

          case 'tool-result': {
            const toolName = streamPart.toolName as string;
            const output = streamPart.output ?? streamPart.result;
            this.sendSSEEvent(res, 'tool_result', { toolName, result: output });
            break;
          }

          case 'error': {
            const errorMsg = String(streamPart.error ?? streamPart.errorText ?? 'Unknown error');
            this.logger.error('Streaming error', undefined, { chatId, error: errorMsg });
            this.sendSSEEvent(res, 'error', { message: 'An error occurred during generation' });
            this.events.emit('completion:error', { chatId, error: errorMsg });
            res.end();
            return;
          }
        }
      }

      // Get final usage info
      const usage = await result.usage;

      // Save assistant message to DB
      if (fullText) {
        await this.messageRepo.create({ chatId, role: 'ASSISTANT', content: fullText });
      }

      // Send done event and close stream
      this.sendSSEEvent(res, 'done', { usage });
      this.events.emit('completion:done', { chatId, usage });
      res.end();
    } catch (error) {
      this.logger.error('Streaming execution error', error as Error, { chatId });
      this.sendSSEEvent(res, 'error', { message: 'An error occurred during generation' });
      this.events.emit('completion:error', { chatId, error: String(error) });
      res.end();
    }
  }

  private sendSSEEvent(res: Response, event: string, data: unknown): void {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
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
