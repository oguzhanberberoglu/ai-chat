import { User } from './user.entity';

export interface IUserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  create(data: { email: string; name?: string; tier?: 'ENTERPRISE' | 'STARTUP' | 'INDIVIDUAL' }): Promise<User>;
}
