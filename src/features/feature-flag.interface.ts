import { FeatureFlagName } from './feature-flag.types';

export interface IFeatureFlagService {
  getValue<T>(flagName: FeatureFlagName): T;
  isEnabled(flagName: FeatureFlagName): boolean;
  reload(): void;
  getAllFlags(): Record<string, unknown>;
}
