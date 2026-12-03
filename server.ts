import "dotenv/config";

import { createApp } from './src/app.js';
import { SPORT } from './src/config/index.js';
import { config } from './src/infra/config.js';
import { closeMongo, getDb } from './src/infra/mongo.js';
import { createRepositories } from './src/repositories/index.js';
import { createAnalyticsService } from './src/services/analytics.service.js';
import { createFootballService } from './src/services/football.service.js';

async function startServer() {
  // Wire everything once: DB → repositories → services → routes.
  const repos = await createRepositories(await getDb(SPORT));
  const app = createApp({
    football: createFootballService(repos),
    analytics: createAnalyticsService(repos.searchEvents),
  });
  const server = app.listen(config.PORT, () => {
    console.log(`Server running on port ${config.PORT}`);
  });

  // `docker stop` sends SIGTERM: finish in-flight requests, then close the DB pool.
  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await closeMongo();
      process.exitCode = 0;
    });
    // Don't hang forever on keep-alive connections.
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch(async (error) => {
  console.error('Failed to start server:', error?.message ?? error);
  await closeMongo().catch(() => {});
  process.exitCode = 1;
});
