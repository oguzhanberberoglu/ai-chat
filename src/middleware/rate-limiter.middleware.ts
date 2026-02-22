import { Request, Response, NextFunction } from 'express';
import { RateLimitError } from '../shared/errors';

interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

interface RateLimitRecord {
  count: number;
  resetTime: number;
}

// In-memory store (per-process; use Redis in production for horizontal scaling)
const rateLimitStore = new Map<string, RateLimitRecord>();

// Periodic cleanup to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimitStore) {
    if (now > record.resetTime) {
      rateLimitStore.delete(key);
    }
  }
}, 60_000);

/**
 * Route-specific rate limiting middleware factory.
 * Creates a rate limiter with configurable window and max requests.
 * Uses userId as the key for authenticated requests.
 */
export function rateLimiter(config: RateLimitConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = req.user?.id ?? req.ip;
    const key = `${userId}:${req.method}:${req.baseUrl}${req.path}`;
    const now = Date.now();

    const record = rateLimitStore.get(key);

    if (!record || now > record.resetTime) {
      rateLimitStore.set(key, { count: 1, resetTime: now + config.windowMs });
      setRateLimitHeaders(res, config.maxRequests, config.maxRequests - 1, now + config.windowMs);
      next();
      return;
    }

    if (record.count >= config.maxRequests) {
      setRateLimitHeaders(res, config.maxRequests, 0, record.resetTime);
      throw new RateLimitError('Too many requests. Please try again later.');
    }

    record.count++;
    setRateLimitHeaders(res, config.maxRequests, config.maxRequests - record.count, record.resetTime);
    next();
  };
}

function setRateLimitHeaders(res: Response, limit: number, remaining: number, resetTime: number): void {
  res.setHeader('X-RateLimit-Limit', limit);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, remaining));
  res.setHeader('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
}

/**
 * Clear rate limit store - useful for testing.
 */
export function clearRateLimitStore(): void {
  rateLimitStore.clear();
}
