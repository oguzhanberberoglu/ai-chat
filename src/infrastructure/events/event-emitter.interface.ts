export interface StreamingEvents {
  'completion:thinking': { chatId: string };
  'completion:tool_execution': { chatId: string; toolName: string };
  'completion:done': { chatId: string; usage?: unknown };
  'completion:error': { chatId: string; error: string };
}

export interface IEventEmitter {
  emit<K extends keyof StreamingEvents>(event: K, data: StreamingEvents[K]): void;
  on<K extends keyof StreamingEvents>(event: K, listener: (data: StreamingEvents[K]) => void): void;
  off<K extends keyof StreamingEvents>(event: K, listener: (data: StreamingEvents[K]) => void): void;
}
