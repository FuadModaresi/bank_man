import {createRoot} from 'react-dom/client';
import {applyThemeToDocument, loadSavedColorMode, loadSavedThemeId} from './config/shirazThemes';
import App from './App.tsx';
import './index.css';

applyThemeToDocument(loadSavedThemeId(), loadSavedColorMode());

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', {scope: '/'}).catch(() => {
      // Ignore registration failures in restricted browser environments.
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
