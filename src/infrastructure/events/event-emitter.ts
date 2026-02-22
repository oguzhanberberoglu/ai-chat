import { EventEmitter } from 'events';
import { singleton, inject } from 'tsyringe';
import { IEventEmitter, StreamingEvents } from './event-emitter.interface';
import { ILogger } from '../logger/logger.interface';
import { DI_TOKENS } from '../../container';

@singleton()
export class TypedEventEmitter implements IEventEmitter {
  private emitter = new EventEmitter();

  constructor(@inject(DI_TOKENS.Logger) private readonly logger: ILogger) {
    this.emitter.setMaxListeners(50);
  }

  emit<K extends keyof StreamingEvents>(event: K, data: StreamingEvents[K]): void {
    this.logger.debug(`Event emitted: ${String(event)}`, { data: data as Record<string, unknown> });
    this.emitter.emit(String(event), data);
  }

  on<K extends keyof StreamingEvents>(event: K, listener: (data: StreamingEvents[K]) => void): void {
    this.emitter.on(String(event), listener);
  }

  off<K extends keyof StreamingEvents>(event: K, listener: (data: StreamingEvents[K]) => void): void {
    this.emitter.off(String(event), listener);
  }
}
