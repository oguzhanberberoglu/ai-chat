import 'reflect-metadata';
import 'dotenv/config';
import './shared/types'; // Load Express global type augmentation
import { container, registerDependencies } from './container';
import { createApp } from './app';
import { DI_TOKENS } from './container';
import type { ILogger } from './infrastructure/logger/logger.interface';
import type { PrismaDatabase } from './infrastructure/database/prisma.client';
import type { AppConfig } from './config/app.config';
import type { IFeatureFlagService } from './features/feature-flag.interface';

async function bootstrap(): Promise<void> {
  // 1. Register all dependencies
  registerDependencies();

  // 2. Resolve core services
  const logger = container.resolve<ILogger>(DI_TOKENS.Logger);
  const database = container.resolve<PrismaDatabase>(DI_TOKENS.Database);
  const config = container.resolve<AppConfig>(DI_TOKENS.AppConfig);

  // 3. Connect to database
  await database.connect();

  // 4. Create Express app (middleware + routes)
  const app = createApp();

  // 5. Start server
  const port = config.get('PORT');
  const host = config.get('HOST');

  const server = app.listen(port, () => {
    logger.info(`Server started on ${host}:${port}`, {
      environment: config.get('NODE_ENV'),
      port,
    });
  });

  // 6. SIGHUP handler for feature flag reload
  process.on('SIGHUP', () => {
    const featureFlagService = container.resolve<IFeatureFlagService>(DI_TOKENS.FeatureFlagService);
    featureFlagService.reload();
    logger.info('Feature flags reloaded via SIGHUP signal');
  });

  // 7. Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);

    server.close(async () => {
      await database.disconnect();
      logger.info('Server shut down successfully');
      process.exit(0);
    });

    // Force shutdown after 10 seconds
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((error) => {
  console.error('Fatal: Failed to start application', error);
  process.exit(1);
});
