// Global Express Request augmentation
// This file uses import() syntax to stay as an ambient module so declare global works with ts-node

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        tier: 'enterprise' | 'startup' | 'individual';
      };
      clientType?: string;
      requestId?: string;
      appCheckVerified?: boolean;
    }
  }
}

export {};
