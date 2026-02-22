import { Request, Response, NextFunction } from 'express';
import { ZodType } from 'zod/v4';
import { ValidationError } from '../shared/errors';

interface ValidationSchema {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

/**
 * Request validation middleware factory.
 * Validates request body, params, and/or query against Zod schemas.
 * This is route-specific middleware, NOT global.
 */
export function validateRequest(schema: ValidationSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const errors: string[] = [];

    if (schema.body) {
      const result = schema.body.safeParse(req.body);
      if (!result.success) {
        errors.push(
          ...result.error.issues.map(
            (e) => `body.${String(e.path.join('.'))}: ${e.message}`,
          ),
        );
      } else {
        req.body = result.data;
      }
    }

    if (schema.params) {
      const result = schema.params.safeParse(req.params);
      if (!result.success) {
        errors.push(
          ...result.error.issues.map(
            (e) => `params.${String(e.path.join('.'))}: ${e.message}`,
          ),
        );
      }
    }

    if (schema.query) {
      const result = schema.query.safeParse(req.query);
      if (!result.success) {
        errors.push(
          ...result.error.issues.map(
            (e) => `query.${String(e.path.join('.'))}: ${e.message}`,
          ),
        );
      } else {
        // In Express 5, req.query is a read-only getter.
        // Use Object.defineProperty to safely override the parsed query data.
        Object.defineProperty(req, 'query', {
          value: result.data as typeof req.query,
          writable: true,
          configurable: true,
        });
      }
    }

    if (errors.length > 0) {
      throw new ValidationError('Validation failed', errors);
    }

    next();
  };
}
