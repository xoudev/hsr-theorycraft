/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { mihomoProxyPlugin } from './server/mihomoProxy.ts';

/**
 * CSP injectée uniquement au build : en dev, Vite/React Refresh ont besoin de scripts inline.
 * img-src autorise jsDelivr (icônes StarRailRes) ; connect-src reste limité à 'self'
 * (l'appel Mihomo passe par le proxy local /api/mihomo).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: https://cdn.jsdelivr.net",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  // frame-ancestors est ignoré dans une balise <meta> : l'anti-framing passe par l'en-tête X-Frame-Options.
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'hsr-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

export default defineConfig({
  plugins: [react(), tailwindcss(), mihomoProxyPlugin(), cspPlugin()],
  server: { headers: securityHeaders, host: '127.0.0.1' },
  preview: { headers: securityHeaders, host: '127.0.0.1' },
  // Les données de jeu sont embarquées volontairement (fonctionnement hors-ligne) : bundle ~570 Ko.
  build: { sourcemap: false, chunkSizeWarningLimit: 800 },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
});
