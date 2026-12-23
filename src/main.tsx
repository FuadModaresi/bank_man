import { createRoot } from 'react-dom/client';
import { applyThemeToDocument, loadSavedColorMode, loadSavedThemeId } from './config/shirazThemes';
import { initPwaOfflineSupport } from './pwa/pwaClient';
import App from './App.tsx';
import './index.css';

applyThemeToDocument(loadSavedThemeId(), loadSavedColorMode());

if (typeof window !== 'undefined') {
  // Register the offline service worker early (Workbox worker in production,
  // dev worker served by server.ts) and request persistent storage support.
  void initPwaOfflineSupport();
}

createRoot(document.getElementById('root')!).render(<App />);
