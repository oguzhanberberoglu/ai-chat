export interface User {
  id: string;
  email: string;
  name: string | null;
  tier: 'ENTERPRISE' | 'STARTUP' | 'INDIVIDUAL';
  createdAt: Date;
  updatedAt: Date;
}
