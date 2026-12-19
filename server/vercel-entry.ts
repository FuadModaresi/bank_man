import express from 'express';
import { createApiRouter } from './api-router.ts';

/**
 * Standalone Express entrypoint for Vercel Services (`api` service).
 *
 * - Exports the Express app directly (no `app.listen()` and no Vite middleware).
 * - Mounted at `/api` to match the top-level rewrite `{ "source": "/api/(.*)", "destination": { "service": "api" } }`.
 * - Strict privacy invariant: ZERO financial data is accepted or stored by this service.
 */
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use('/api', createApiRouter());

app.use('/api', (_req, res) => {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: 'مسیر API مورد نظر یافت نشد.',
  });
});

export default app;
