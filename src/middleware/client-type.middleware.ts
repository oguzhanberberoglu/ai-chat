import { Request, Response, NextFunction } from 'express';
import { ClientType } from '../shared/types/client-type.enum';

/**
 * Client type detection middleware.
 * Reads the x-client-type header to determine client platform.
 * Defaults to 'web' if not specified or invalid.
 * Order: 3rd in the middleware chain.
 */
export function clientTypeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const clientHeader = (req.headers['x-client-type'] as string)?.toLowerCase();
  const validTypes = Object.values(ClientType) as string[];

  req.clientType = validTypes.includes(clientHeader)
    ? (clientHeader as ClientType)
    : ClientType.WEB;

  next();
}
