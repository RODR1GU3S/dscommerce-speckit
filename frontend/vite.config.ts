import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import { apiProxyRoute, isApiContext, loopbackOrigin } from './src/api/config';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, ['VITE_', 'API_PROXY_']);
  const context = env.VITE_API_CONTEXT ?? '';
  if (!isApiContext(context)) {
    throw new Error('VITE_API_CONTEXT deve ser vazio ou /api.');
  }

  const target = loopbackOrigin(env.API_PROXY_TARGET ?? 'http://127.0.0.1:8080');
  if (target === null) {
    throw new Error('API_PROXY_TARGET deve ser uma origem HTTP(S) em loopback.');
  }

  // O regex considera a URL inteira; query e contexto seguem intactos ao Java.
  const apiRoute = apiProxyRoute(context);
  const proxy: Record<string, ProxyOptions> = {
    [apiRoute]: {
      target,
      changeOrigin: true,
      followRedirects: false,
      ws: false,
      configure(proxyServer) {
        proxyServer.on('error', (_error, request, response) => {
          if ('writeHead' in response && !response.headersSent) {
            response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
            response.end(JSON.stringify({
              status: 502,
              error: 'Bad Gateway',
              message: 'Backend indisponível.',
              path: (request.url ?? '').split('?')[0],
            }));
          }
        });
      },
    },
  };

  return {
    root: import.meta.dirname,
    base: '/',
    // A navegação da SPA usa fragmentos; não há fallback de paths para index.html.
    appType: 'mpa',
    plugins: [react()],
    build: { target: 'es2022' },
    server: { host: '127.0.0.1', port: 5173, strictPort: true, cors: false, proxy },
    preview: { host: '127.0.0.1', port: 5173, strictPort: true, cors: false, proxy },
  };
});
