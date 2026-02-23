import { Request, Response, NextFunction } from 'express';
import { container } from 'tsyringe';
import { RateLimitError } from '../shared/errors';
import { IFeatureFlagService } from '../features/feature-flag.interface';
import { DI_TOKENS } from '../container';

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
 *
 * The effective max requests is capped by the RATE_LIMIT_PER_MINUTE
 * feature flag, allowing runtime adjustment without redeployment.
 */
export function rateLimiter(config: RateLimitConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Read RATE_LIMIT_PER_MINUTE feature flag to allow runtime adjustment
    let effectiveMax = config.maxRequests;
    try {
      const featureFlagService = container.resolve<IFeatureFlagService>(DI_TOKENS.FeatureFlagService);
      const flagLimit = featureFlagService.getValue<number>('RATE_LIMIT_PER_MINUTE');
      // The route-specific limit is capped by the global feature flag
      effectiveMax = Math.min(config.maxRequests, flagLimit);
    } catch {
      // Feature flag service may not be registered in test environments
    }

    const userId = req.user?.id ?? req.ip;
    const key = `${userId}:${req.method}:${req.baseUrl}${req.path}`;
    const now = Date.now();

    const record = rateLimitStore.get(key);

    if (!record || now > record.resetTime) {
      rateLimitStore.set(key, { count: 1, resetTime: now + config.windowMs });
      setRateLimitHeaders(res, effectiveMax, effectiveMax - 1, now + config.windowMs);
      next();
      return;
    }

    if (record.count >= effectiveMax) {
      setRateLimitHeaders(res, effectiveMax, 0, record.resetTime);
      throw new RateLimitError('Too many requests. Please try again later.');
    }

    record.count++;
    setRateLimitHeaders(res, effectiveMax, effectiveMax - record.count, record.resetTime);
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
