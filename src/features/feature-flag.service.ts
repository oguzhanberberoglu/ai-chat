import { singleton, inject } from 'tsyringe';
import { IFeatureFlagService } from './feature-flag.interface';
import { FeatureFlagName, FEATURE_FLAG_DEFINITIONS } from './feature-flag.types';
import { ILogger } from '../infrastructure/logger/logger.interface';
import { DI_TOKENS } from '../container';

@singleton()
export class FeatureFlagService implements IFeatureFlagService {
  private flags: Map<string, unknown> = new Map();

  constructor(@inject(DI_TOKENS.Logger) private readonly logger: ILogger) {
    this.loadFlags();
  }

  /**
   * Load or reload feature flags from environment variables.
   * Environment variables use the FF_ prefix (e.g., FF_STREAMING_ENABLED).
   */
  loadFlags(): void {
    for (const [name, definition] of Object.entries(FEATURE_FLAG_DEFINITIONS)) {
      const envKey = `FF_${name}`;
      const envValue = process.env[envKey];

      if (envValue !== undefined) {
        const parsed = this.parseValue(envValue, definition.type);

        if (definition.validate && !definition.validate(parsed)) {
          this.logger.warn(`Feature flag ${name} value ${String(parsed)} failed validation, using default`, {
            flag: name,
            value: parsed,
            default: definition.defaultValue,
          });
          this.flags.set(name, definition.defaultValue);
        } else {
          this.flags.set(name, parsed);
        }
      } else {
        this.flags.set(name, definition.defaultValue);
      }
    }

    this.logger.info('Feature flags loaded', { flags: Object.fromEntries(this.flags) });
  }

  getValue<T>(flagName: FeatureFlagName): T {
    const value = this.flags.get(flagName);
    if (value === undefined) {
      const def = FEATURE_FLAG_DEFINITIONS[flagName];
      return def.defaultValue as T;
    }
    return value as T;
  }

  isEnabled(flagName: FeatureFlagName): boolean {
    return this.getValue<boolean>(flagName);
  }

  reload(): void {
    this.loadFlags();
    this.logger.info('Feature flags reloaded');
  }

  getAllFlags(): Record<string, unknown> {
    return Object.fromEntries(this.flags);
  }

  private parseValue(value: string, type: string): unknown {
    switch (type) {
      case 'boolean':
        return value.toLowerCase() === 'true';
      case 'number':
        return Number(value);
      case 'string':
        return value;
      default:
        return value;
    }
  }
}
