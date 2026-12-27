import { createApp } from './app.js';
import { initDb, seedDatabase } from './config/db.js';
import { initRedis } from './config/redis.js';

let initPromise = null;

function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      await initDb();
      await seedDatabase();
      initRedis();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const app = createApp();

// Ensure DB schema & seed run once per serverless cold start before route handlers
const vercelApp = async (req, res) => {
  await ensureInitialized();
  return app(req, res);
};

export default vercelApp;
