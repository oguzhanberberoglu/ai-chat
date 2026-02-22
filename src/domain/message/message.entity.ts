import { Prisma } from '@prisma/client';

export interface Message {
  id: string;
  chatId: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL';
  content: string;
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
}

export interface MessageHistoryResult {
  messages: Message[];
  truncated: boolean;
  total: number;
}
