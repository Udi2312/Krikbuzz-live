import http from 'http';
import { env } from './config/env.js';
import { closeDb, initDb, seedDatabase } from './config/db.js';
import { closeRedis, initRedis } from './config/redis.js';
import { createApp } from './app.js';
import { wsHub } from './services/wsHub.js';
import { startSimulator, stopSimulator } from './services/simulator.js';

async function bootstrap() {
  await initDb();
  await seedDatabase();
  initRedis();

  const app = createApp();
  const server = http.createServer(app);
  await wsHub.attach(server);

  if (env.enableSimulator) {
    startSimulator(env.simIntervalMs);
  }

  server.listen(env.port, () => {
    console.log(
      `Krikbuzz Live server listening on http://localhost:${env.port} (simulator=${env.enableSimulator}, llm=${env.llmProvider})`
    );
  });

  const shutdown = async () => {
    stopSimulator();
    await wsHub.close();
    await closeRedis();
    await closeDb();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
