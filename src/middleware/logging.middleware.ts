import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { container } from 'tsyringe';
import { ILogger } from '../infrastructure/logger/logger.interface';
import { DI_TOKENS } from '../container';

/**
 * Request/response logging middleware.
 * Generates a unique request ID and logs request/response details.
 * Order: 4th in the middleware chain (after client type detection).
 */
export function loggingMiddleware(req: Request, res: Response, next: NextFunction): void {
  const logger = container.resolve<ILogger>(DI_TOKENS.Logger);
  const requestId = uuidv4();
  const startTime = Date.now();

  // Attach request ID
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  // Log incoming request
  logger.info('Incoming request', {
    requestId,
    method: req.method,
    path: req.path,
    clientType: req.clientType,
    userId: req.user?.id,
  });

  // Log response on finish
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.info('Request completed', {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
    });
  });

  next();
}
