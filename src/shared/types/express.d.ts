import { ClientType } from './client-type.enum';

export interface AuthUser {
  id: string;
  email: string;
  tier: 'enterprise' | 'startup' | 'individual';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      clientType?: ClientType;
      requestId?: string;
      appCheckVerified?: boolean;
    }
  }
}

export interface AuthenticatedRequest extends Express.Request {
  user: AuthUser;
  clientType: ClientType;
  requestId: string;
  appCheckVerified: boolean;
}
