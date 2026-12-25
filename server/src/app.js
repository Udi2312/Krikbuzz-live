import express from 'express';
import cors from 'cors';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import matchesRouter from './routes/matches.js';
import predictionsRouter from './routes/predictions.js';
import chatRouter from './routes/chat.js';
import askRouter from './routes/ask.js';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/matches', predictionsRouter);
  app.use('/api/matches', chatRouter);
  app.use('/api/matches', askRouter);

  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) {
      console.error('Unhandled server error:', err);
    }
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
