import { FeatureFlagName, FeatureFlagDefinition, FEATURE_FLAG_DEFINITIONS } from '../features/feature-flag.types';

export function getFeatureFlagDefaults(): Record<FeatureFlagName, FeatureFlagDefinition> {
  return FEATURE_FLAG_DEFINITIONS;
}
