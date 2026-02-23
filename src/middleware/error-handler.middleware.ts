import { Request, Response, NextFunction } from 'express';
import { container } from 'tsyringe';
import { AppError } from '../shared/errors';
import { ApiResponse } from '../shared/utils/response.helper';
import { ILogger } from '../infrastructure/logger/logger.interface';
import { DI_TOKENS } from '../container';

/**
 * Global error handling middleware.
 * Must be registered LAST in the middleware chain.
 * Handles both known AppError subclasses and unexpected errors.
 */
export function errorHandlerMiddleware(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const logger = container.resolve<ILogger>(DI_TOKENS.Logger);

  // Handle JSON parse errors from express.json()
  if (err instanceof SyntaxError && 'body' in err) {
    logger.warn('JSON parse error', {
      message: err.message,
      path: req.path,
      method: req.method,
      requestId: req.requestId,
    });

    res.status(400).json(ApiResponse.error('Invalid JSON in request body', 400));
    return;
  }

  if (err instanceof AppError) {
    logger.warn('Application error', {
      statusCode: err.statusCode,
      message: err.message,
      path: req.path,
      method: req.method,
      requestId: req.requestId,
    });

    res.status(err.statusCode).json(ApiResponse.error(err.message, err.statusCode, err.details));
    return;
  }

  // Unexpected error
  logger.error('Unexpected error', err, {
    path: req.path,
    method: req.method,
    requestId: req.requestId,
  });

  res.status(500).json(ApiResponse.error('Internal Server Error', 500));
}
