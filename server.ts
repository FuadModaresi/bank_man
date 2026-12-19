import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './server/api-router.ts';

const PORT = Number(process.env['PORT'] ?? '3000');
const HOST = '0.0.0.0';

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Mount minimal identity, device registration, and Ed25519 license endpoints.
  // Strict privacy invariant: ZERO financial data is accepted or stored by this server.
  app.use('/api', createApiRouter());

  // Ensure manifest.webmanifest always serves with standard PWA MIME type.
  app.get('/manifest.webmanifest', (_req, res) => {
    const manifestPath =
      process.env['NODE_ENV'] === 'production'
        ? path.resolve(process.cwd(), 'dist', 'manifest.webmanifest')
        : path.resolve(process.cwd(), 'public', 'manifest.webmanifest');
    if (fs.existsSync(manifestPath)) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(manifestPath);
    } else {
      res.status(404).end();
    }
  });

  if (process.env['NODE_ENV'] === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.get('/sw.js', (_req, res, next) => {
      const swPath = path.resolve(distDir, 'sw.js');
      if (fs.existsSync(swPath)) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Service-Worker-Allowed', '/');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(swPath);
      } else {
        next();
      }
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    // Serve a lightweight classic Service Worker directly in dev mode so PWA
    // installability works even when HMR WebSockets are disabled by a proxy.
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.send(`
const DEV_CACHE = 'bm-dev-shell-v1';
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || event.request.method !== 'GET') {
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
`.trimStart());
    });
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`Bank Manager server running on http://${HOST}:${PORT}`);
  });
}

void startServer();
