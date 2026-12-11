import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Polices auto-hébergées (bundle Vite) : aucun appel à un CDN de polices, la CSP reste font-src 'self'.
import '@fontsource-variable/overpass/wght.css';
// Ce paquet n'exporte pas « wght.css » tel quel (son export « ./* » ajoute déjà .css) ; sa racine (index.css) est
// le même fichier que wght.css (vérifié avec diff), seul l'axe de graisse est fourni.
import '@fontsource-variable/big-shoulders-display';
import './index.css';
import { App } from './App';
import { ErrorBoundary } from './ui/components/ErrorBoundary';

const root = document.getElementById('root');
if (!root) throw new Error('#root introuvable');
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
