import { Request, Response, NextFunction } from 'express';
import { container } from 'tsyringe';
import { FeatureFlagName } from '../features/feature-flag.types';
import { IFeatureFlagService } from '../features/feature-flag.interface';
import { DI_TOKENS } from '../container';

/**
 * Route-specific feature flag middleware.
 *
 * Resolves the specified feature flags and attaches their current values
 * to `req.featureFlags` so downstream handlers can access them without
 * direct coupling to the FeatureFlagService.
 *
 * This is route-specific middleware (not global) as required by the case study.
 * Actual behaviour switching is done via the Strategy pattern in the service layer.
 *
 * @example
 *   router.get('/chats', featureCheck('PAGINATION_LIMIT'), handler);
 *   // req.featureFlags = { PAGINATION_LIMIT: 20 }
 */
export function featureCheck(...flagNames: FeatureFlagName[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const featureFlagService = container.resolve<IFeatureFlagService>(DI_TOKENS.FeatureFlagService);

    // Resolve and attach flag values to request for downstream use
    const flags: Record<string, unknown> = {};
    for (const name of flagNames) {
      flags[name] = featureFlagService.getValue(name);
    }
    (req as unknown as Record<string, unknown>).featureFlags = flags;

    next();
  };
}
