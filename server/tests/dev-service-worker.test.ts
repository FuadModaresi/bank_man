import { describe, expect, it } from 'vitest';
import {
  buildDevServiceWorkerScript,
  DEV_SERVICE_WORKER_CACHE_PREFIX,
} from '../dev-service-worker.ts';

describe('development service worker script', () => {
  it('precaches the app shell, offline page, and Vite module graph', () => {
    const script = buildDevServiceWorkerScript();
    expect(script).toContain(DEV_SERVICE_WORKER_CACHE_PREFIX);
    expect(script).toContain("'/index.html'");
    expect(script).toContain("'/offline.html'");
    expect(script).toContain("'/manifest.webmanifest'");
    expect(script).toContain('precacheModuleGraph');
    expect(script).toContain("enqueue('/src/main.tsx'");
  });

  it('never intercepts or caches API requests or the worker script', () => {
    const script = buildDevServiceWorkerScript();
    expect(script).toContain("url.pathname.startsWith('/api/') || url.pathname === '/sw.js'");
    expect(script).toContain("if (url.pathname.startsWith('/api/')) return false;");
    expect(script).not.toMatch(/cache\.put\(request[^)]*api/);
  });
});
