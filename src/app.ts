import express, { Express } from 'express';
import { container } from 'tsyringe';
import { appCheckMiddleware } from './middleware/app-check.middleware';
import { authMiddleware } from './middleware/auth.middleware';
import { clientTypeMiddleware } from './middleware/client-type.middleware';
import { loggingMiddleware } from './middleware/logging.middleware';
import { errorHandlerMiddleware } from './middleware/error-handler.middleware';
import { createChatRoutes } from './domain/chat/chat.routes';
import { ApiResponse } from './shared/utils/response.helper';
import { PrismaDatabase } from './infrastructure/database/prisma.client';
import { IFeatureFlagService } from './features/feature-flag.interface';
import { DI_TOKENS } from './container';

export function createApp(): Express {
  const app = express();

  // --- Body parsing ---
  app.use(express.json());

  // --- Health check (no auth required) ---
  app.get('/health', async (_req, res) => {
    const database = container.resolve<PrismaDatabase>(DI_TOKENS.Database);
    const dbHealthy = await database.healthCheck();

    const status = dbHealthy ? 200 : 503;
    res.status(status).json(
      ApiResponse.success({
        status: dbHealthy ? 'healthy' : 'unhealthy',
        database: dbHealthy ? 'connected' : 'disconnected',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      }),
    );
  });

  // --- Admin endpoints (no auth required for simplicity) ---
  app.get('/admin/feature-flags', (_req, res) => {
    const featureFlagService = container.resolve<IFeatureFlagService>(DI_TOKENS.FeatureFlagService);
    res.json(ApiResponse.success(featureFlagService.getAllFlags()));
  });

  app.post('/admin/feature-flags/reload', (_req, res) => {
    const featureFlagService = container.resolve<IFeatureFlagService>(DI_TOKENS.FeatureFlagService);
    featureFlagService.reload();
    res.json(
      ApiResponse.success({
        message: 'Feature flags reloaded successfully',
        flags: featureFlagService.getAllFlags(),
      }),
    );
  });

  // --- Global middleware pipeline (ORDER MATTERS) ---
  // 1. Firebase App Check verification (mock)
  app.use('/api', appCheckMiddleware);

  // 2. Authentication (JWT validation)
  app.use('/api', authMiddleware);

  // 3. Client type detection (Web/Mobile/Desktop)
  app.use('/api', clientTypeMiddleware);

  // 4. Request logging
  app.use('/api', loggingMiddleware);

  // --- API Routes ---
  // Rate limiting and request validation are route-specific (inside createChatRoutes)
  app.use('/api', createChatRoutes());

  // --- Error handler (MUST be last) ---
  app.use(errorHandlerMiddleware);

  return app;
}
