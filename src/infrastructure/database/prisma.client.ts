import { singleton, inject } from 'tsyringe';
import { PrismaClient } from '@prisma/client';
import { ILogger } from '../logger/logger.interface';
import { DI_TOKENS } from '../../container';

@singleton()
export class PrismaDatabase {
  private client: PrismaClient;

  constructor(@inject(DI_TOKENS.Logger) private readonly logger: ILogger) {
    this.client = new PrismaClient({
      log: [
        { level: 'error', emit: 'event' },
        { level: 'warn', emit: 'event' },
      ],
    });

    this.client.$on('error' as never, (e: { message: string }) => {
      this.logger.error('Prisma error', undefined, { message: e.message });
    });

    this.client.$on('warn' as never, (e: { message: string }) => {
      this.logger.warn('Prisma warning', { message: e.message });
    });
  }

  getClient(): PrismaClient {
    return this.client;
  }

  async connect(): Promise<void> {
    await this.client.$connect();
    this.logger.info('Database connected');
  }

  async disconnect(): Promise<void> {
    await this.client.$disconnect();
    this.logger.info('Database disconnected');
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.client.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
