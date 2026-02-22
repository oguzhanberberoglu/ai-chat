import 'reflect-metadata';
import { mock, MockProxy } from 'jest-mock-extended';
import { FeatureFlagService } from '../../../features/feature-flag.service';
import { ILogger } from '../../../infrastructure/logger/logger.interface';

describe('FeatureFlagService', () => {
  let logger: MockProxy<ILogger>;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
    logger = mock<ILogger>();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  function createService(): FeatureFlagService {
    // The constructor calls loadFlags(), so env vars must be set before instantiation
    return new (FeatureFlagService as any)(logger);
  }

  describe('loading from env vars (FF_ prefix)', () => {
    it('should load STREAMING_ENABLED from FF_STREAMING_ENABLED', () => {
      process.env.FF_STREAMING_ENABLED = 'false';
      const service = createService();

      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(false);
    });

    it('should load PAGINATION_LIMIT from FF_PAGINATION_LIMIT', () => {
      process.env.FF_PAGINATION_LIMIT = '50';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(50);
    });

    it('should load AI_TOOLS_ENABLED from FF_AI_TOOLS_ENABLED', () => {
      process.env.FF_AI_TOOLS_ENABLED = 'true';
      const service = createService();

      expect(service.getValue<boolean>('AI_TOOLS_ENABLED')).toBe(true);
    });

    it('should load CHAT_HISTORY_ENABLED from FF_CHAT_HISTORY_ENABLED', () => {
      process.env.FF_CHAT_HISTORY_ENABLED = 'false';
      const service = createService();

      expect(service.getValue<boolean>('CHAT_HISTORY_ENABLED')).toBe(false);
    });

    it('should parse boolean "true" (case-insensitive) correctly', () => {
      process.env.FF_STREAMING_ENABLED = 'True';
      const service = createService();

      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(true);
    });

    it('should parse boolean "false" correctly', () => {
      process.env.FF_STREAMING_ENABLED = 'false';
      const service = createService();

      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(false);
    });

    it('should parse number values correctly', () => {
      process.env.FF_PAGINATION_LIMIT = '75';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(75);
    });

    it('should log loaded flags on construction', () => {
      const service = createService();

      expect(logger.info).toHaveBeenCalledWith(
        'Feature flags loaded',
        expect.objectContaining({ flags: expect.any(Object) }),
      );
    });
  });

  describe('default values when env vars not set', () => {
    it('should default STREAMING_ENABLED to true', () => {
      delete process.env.FF_STREAMING_ENABLED;
      const service = createService();

      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(true);
    });

    it('should default PAGINATION_LIMIT to 20', () => {
      delete process.env.FF_PAGINATION_LIMIT;
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(20);
    });

    it('should default AI_TOOLS_ENABLED to false', () => {
      delete process.env.FF_AI_TOOLS_ENABLED;
      const service = createService();

      expect(service.getValue<boolean>('AI_TOOLS_ENABLED')).toBe(false);
    });

    it('should default CHAT_HISTORY_ENABLED to true', () => {
      delete process.env.FF_CHAT_HISTORY_ENABLED;
      const service = createService();

      expect(service.getValue<boolean>('CHAT_HISTORY_ENABLED')).toBe(true);
    });
  });

  describe('validation', () => {
    it('should accept PAGINATION_LIMIT of 10 (minimum)', () => {
      process.env.FF_PAGINATION_LIMIT = '10';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(10);
    });

    it('should accept PAGINATION_LIMIT of 100 (maximum)', () => {
      process.env.FF_PAGINATION_LIMIT = '100';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(100);
    });

    it('should reject PAGINATION_LIMIT below 10 and use default', () => {
      process.env.FF_PAGINATION_LIMIT = '5';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(20);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('PAGINATION_LIMIT'),
        expect.objectContaining({
          flag: 'PAGINATION_LIMIT',
          value: 5,
          default: 20,
        }),
      );
    });

    it('should reject PAGINATION_LIMIT above 100 and use default', () => {
      process.env.FF_PAGINATION_LIMIT = '200';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(20);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('PAGINATION_LIMIT'),
        expect.objectContaining({
          flag: 'PAGINATION_LIMIT',
          value: 200,
          default: 20,
        }),
      );
    });

    it('should reject PAGINATION_LIMIT of 0 and use default', () => {
      process.env.FF_PAGINATION_LIMIT = '0';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(20);
    });

    it('should reject negative PAGINATION_LIMIT and use default', () => {
      process.env.FF_PAGINATION_LIMIT = '-10';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(20);
    });
  });

  describe('reload()', () => {
    it('should reload flags from environment variables', () => {
      const service = createService();

      // Initially default
      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(true);

      // Change env and reload
      process.env.FF_STREAMING_ENABLED = 'false';
      service.reload();

      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(false);
    });

    it('should log reload event', () => {
      const service = createService();
      logger.info.mockClear();

      service.reload();

      // loadFlags logs "Feature flags loaded", then reload logs "Feature flags reloaded"
      expect(logger.info).toHaveBeenCalledWith('Feature flags loaded', expect.any(Object));
      expect(logger.info).toHaveBeenCalledWith('Feature flags reloaded');
    });

    it('should pick up new numeric values after reload', () => {
      process.env.FF_PAGINATION_LIMIT = '30';
      const service = createService();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(30);

      process.env.FF_PAGINATION_LIMIT = '60';
      service.reload();

      expect(service.getValue<number>('PAGINATION_LIMIT')).toBe(60);
    });

    it('should revert to defaults if env vars are removed', () => {
      process.env.FF_STREAMING_ENABLED = 'false';
      const service = createService();

      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(false);

      delete process.env.FF_STREAMING_ENABLED;
      service.reload();

      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(true);
    });
  });

  describe('isEnabled()', () => {
    it('should return true for enabled boolean flags', () => {
      process.env.FF_STREAMING_ENABLED = 'true';
      const service = createService();

      expect(service.isEnabled('STREAMING_ENABLED')).toBe(true);
    });

    it('should return false for disabled boolean flags', () => {
      process.env.FF_STREAMING_ENABLED = 'false';
      const service = createService();

      expect(service.isEnabled('STREAMING_ENABLED')).toBe(false);
    });

    it('should return default value when env var not set', () => {
      delete process.env.FF_AI_TOOLS_ENABLED;
      const service = createService();

      // Default for AI_TOOLS_ENABLED is false
      expect(service.isEnabled('AI_TOOLS_ENABLED')).toBe(false);
    });

    it('should return default true for CHAT_HISTORY_ENABLED when not set', () => {
      delete process.env.FF_CHAT_HISTORY_ENABLED;
      const service = createService();

      expect(service.isEnabled('CHAT_HISTORY_ENABLED')).toBe(true);
    });
  });

  describe('getValue() type coercion', () => {
    it('should coerce string "true" to boolean true', () => {
      process.env.FF_STREAMING_ENABLED = 'true';
      const service = createService();

      const value = service.getValue<boolean>('STREAMING_ENABLED');
      expect(value).toBe(true);
      expect(typeof value).toBe('boolean');
    });

    it('should coerce string "false" to boolean false', () => {
      process.env.FF_STREAMING_ENABLED = 'false';
      const service = createService();

      const value = service.getValue<boolean>('STREAMING_ENABLED');
      expect(value).toBe(false);
      expect(typeof value).toBe('boolean');
    });

    it('should coerce string number to numeric type', () => {
      process.env.FF_PAGINATION_LIMIT = '42';
      const service = createService();

      const value = service.getValue<number>('PAGINATION_LIMIT');
      expect(value).toBe(42);
      expect(typeof value).toBe('number');
    });

    it('should not treat arbitrary strings as true for boolean type', () => {
      process.env.FF_STREAMING_ENABLED = 'yes';
      const service = createService();

      // "yes".toLowerCase() !== "true", so it should be false
      expect(service.getValue<boolean>('STREAMING_ENABLED')).toBe(false);
    });
  });

  describe('getAllFlags()', () => {
    it('should return all flags as a plain object', () => {
      process.env.FF_STREAMING_ENABLED = 'false';
      process.env.FF_PAGINATION_LIMIT = '50';
      const service = createService();

      const flags = service.getAllFlags();
      expect(flags).toEqual(
        expect.objectContaining({
          STREAMING_ENABLED: false,
          PAGINATION_LIMIT: 50,
        }),
      );
    });

    it('should include all defined feature flags', () => {
      const service = createService();
      const flags = service.getAllFlags();

      expect(flags).toHaveProperty('STREAMING_ENABLED');
      expect(flags).toHaveProperty('PAGINATION_LIMIT');
      expect(flags).toHaveProperty('AI_TOOLS_ENABLED');
      expect(flags).toHaveProperty('CHAT_HISTORY_ENABLED');
    });
  });
});
