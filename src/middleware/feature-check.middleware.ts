import { Request, Response, NextFunction } from 'express';
import { container } from 'tsyringe';
import { AppError } from '../shared/errors';
import { FeatureFlagName } from '../features/feature-flag.types';
import { IFeatureFlagService } from '../features/feature-flag.interface';
import { DI_TOKENS } from '../container';

/**
 * Route-specific feature flag check middleware.
 * Gates access to a route based on whether a feature flag is enabled.
 */
export function featureCheck(flagName: FeatureFlagName) {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    const featureFlagService = container.resolve<IFeatureFlagService>(DI_TOKENS.FeatureFlagService);

    if (!featureFlagService.isEnabled(flagName)) {
      throw new AppError(403, `Feature '${flagName}' is currently disabled`);
    }

    next();
  };
}
