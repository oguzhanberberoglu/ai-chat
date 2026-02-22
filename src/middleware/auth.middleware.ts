import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../shared/errors';

interface JwtPayload {
  sub: string;
  email: string;
  tier: 'enterprise' | 'startup' | 'individual';
}

/**
 * JWT Authentication middleware (simplified/mocked).
 * Validates the Authorization header and attaches user info to the request.
 * Order: 2nd in the middleware chain.
 */
export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing or invalid Authorization header');
  }

  const token = authHeader.split(' ')[1];

  try {
    const secret = process.env.JWT_SECRET || 'dev-secret-change-in-production';
    const decoded = jwt.verify(token, secret) as JwtPayload;

    req.user = {
      id: decoded.sub,
      email: decoded.email,
      tier: decoded.tier,
    };

    next();
  } catch {
    throw new UnauthorizedError('Invalid or expired token');
  }
}

/**
 * Helper to generate a simplified JWT for testing purposes.
 */
export function generateTestToken(payload: { sub: string; email: string; tier: string }): string {
  const secret = process.env.JWT_SECRET || 'dev-secret-change-in-production';
  return jwt.sign(payload, secret, { expiresIn: '24h' });
}
