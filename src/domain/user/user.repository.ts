import { injectable, inject } from 'tsyringe';
import { IUserRepository } from './user.repository.interface';
import { User } from './user.entity';
import { PrismaDatabase } from '../../infrastructure/database/prisma.client';
import { DI_TOKENS } from '../../container';

@injectable()
export class UserRepository implements IUserRepository {
  constructor(@inject(DI_TOKENS.Database) private readonly database: PrismaDatabase) {}

  async findById(id: string): Promise<User | null> {
    return this.database.getClient().user.findUnique({ where: { id } });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.database.getClient().user.findUnique({ where: { email } });
  }

  async create(data: { email: string; name?: string; tier?: 'ENTERPRISE' | 'STARTUP' | 'INDIVIDUAL' }): Promise<User> {
    return this.database.getClient().user.create({ data });
  }
}
