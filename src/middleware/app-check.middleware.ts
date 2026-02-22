import { Request, Response, NextFunction } from 'express';
import { UnauthorizedError } from '../shared/errors';

/**
 * Firebase App Check verification middleware (mocked).
 * In production, this would verify the token with Firebase Admin SDK.
 * Order: 1st in the middleware chain.
 */
export function appCheckMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const appCheckToken = req.headers['x-firebase-appcheck'] as string | undefined;

  if (!appCheckToken) {
    throw new UnauthorizedError('Missing Firebase App Check token');
  }

  // Mocked verification - in production, verify with Firebase Admin SDK
  if (appCheckToken === 'invalid') {
    throw new UnauthorizedError('Invalid Firebase App Check token');
  }

  // Mark request as verified
  req.appCheckVerified = true;
  next();
}
