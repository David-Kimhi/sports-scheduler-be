import "dotenv/config";

import { createApp } from './src/app.js';
import { API_MODULE, SPORT } from './src/config/index.js';
import { config } from './src/infra/config.js';
import { closeMongo } from './src/infra/mongo.js';
import { initializeModels } from './src/models/initializer.js';

async function startServer() {
  await initializeModels(SPORT, API_MODULE);

  const app = createApp();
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
