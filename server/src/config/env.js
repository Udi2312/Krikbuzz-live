import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

// Also load Neon-managed .env.local from repo root during non-test runs if DATABASE_URL is not set
if (!process.env.VITEST && !process.env.DATABASE_URL) {
  const rootEnvLocal = path.resolve(__dirname, '../../../.env.local');
  dotenv.config({ path: rootEnvLocal, override: true });
}

const isVitest = Boolean(process.env.VITEST);

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  databaseUrl: isVitest ? (process.env.TEST_DATABASE_URL || '') : (process.env.DATABASE_URL || ''),
  redisUrl: isVitest ? (process.env.TEST_REDIS_URL || '') : (process.env.REDIS_URL || ''),
  jwtSecret: process.env.JWT_SECRET || 'dev-krikbuzz-secret-key-change-in-prod',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@krikbuzz.live',
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin@1234',
  llmProvider: isVitest ? 'mock' : (process.env.LLM_PROVIDER || 'mock').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3-flash-preview',
  geminiLiteModel: process.env.GEMINI_LITE_MODEL || 'gemini-flash-lite-latest',
  groqApiKey: process.env.GROQ_API_KEY || '',
  simIntervalMs: Number(process.env.SIM_INTERVAL_MS || 3000),
  enableSimulator: process.env.ENABLE_SIMULATOR !== 'false',
};
