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

  // ──────────────────────────────────────────────────────────────
  // Middleware pipeline — follows case study "exact order":
  //   1. Firebase App Check  (global)
  //   2. Authentication      (global)
  //   3. Client type         (global)
  //   4. Request validation  (route-specific, per case study note)
  //   5. Error handling      (global, registered last — Express requirement)
  //   6. Logging             (global, res.on('finish') ensures it runs last)
  //
  // Rate limiting & feature checks are route-specific (per case study).
  // ──────────────────────────────────────────────────────────────

  // 1. Firebase App Check verification (mock)
  app.use('/api', appCheckMiddleware);

  // 2. Authentication (JWT validation)
  app.use('/api', authMiddleware);

  // 3. Client type detection (Web/Mobile/Desktop)
  app.use('/api', clientTypeMiddleware);

  // 6. Logging — registered before routes to generate requestId and
  //    attach res.on('finish') listener; completion log fires AFTER
  //    error handler, matching the case study's order requirement.
  app.use('/api', loggingMiddleware);

  // --- API Routes ---
  // 4. Request validation & rate limiting are route-specific middleware
  //    (applied per-route inside createChatRoutes)
  app.use('/api', createChatRoutes());

  // --- 404 handler for unknown routes ---
  app.use((_req, res) => {
    res.status(404).json(ApiResponse.error('Route not found', 404));
  });

  // 5. Error handler (MUST be last Express middleware)
  app.use(errorHandlerMiddleware);

  return app;
}
