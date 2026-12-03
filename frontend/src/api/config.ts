/** Shared browser/proxy boundary. No environment discovery or alternate destination. */
export type ApiContext = '' | '/api';

export interface ApiBase {
  readonly origin: string;
  readonly context: ApiContext;
}

export function isApiContext(context: string): context is ApiContext {
  return context === '' || context === '/api';
}

/** Only literal loopback origins; reject URL normalization of paths/credentials. */
export function loopbackOrigin(source: string): string | null {
  if (typeof source !== 'string') return null;
  try {
    const url = new URL(source);
    if (!['http:', 'https:'].includes(url.protocol) ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
        url.username !== '' || url.password !== '' ||
        url.pathname !== '/' || url.search !== '' || url.hash !== '') return null;
    // A single root slash is harmless; no whitespace, escaped host or dot paths.
    return source === url.origin || source === url.origin + '/' ? url.origin : null;
  } catch {
    return null;
  }
}

export function apiBase(origin: string, context: string): ApiBase | null {
  const trustedOrigin = loopbackOrigin(origin);
  return trustedOrigin !== null && isApiContext(context)
    ? Object.freeze({ origin: trustedOrigin, context }) : null;
}

const ROUTES = '/(?:products(?:/[0-9]+)?|login|orders(?:/[0-9]+)?)';

/** Context-relative API paths only. Matching must consume even a final newline. */
export function isApiPath(path: string): boolean {
  if (typeof path !== 'string') return false;
  return new RegExp('^' + ROUTES + '$').exec(path)?.[0] === path;
}

export function apiProxyRoute(context: ApiContext): string {
  // (?![\s\S]) is the absolute end, unlike $ before a final newline.
  return '^' + context + ROUTES + '(?:\\?[^#\\r\\n]*)?(?![\\s\\S])';
}

export function isApiOperation(method: string, path: string): boolean {
  if (!isApiPath(path)) return false;
  return method === 'GET' ? path !== '/login'
    : method === 'POST' && (path === '/login' || path === '/orders');
}

/** Consumer query fields only; credentials cannot be introduced as query keys. */
export function isApiQueryKey(method: string, path: string, key: string): boolean {
  return method === 'GET' &&
    ((path === '/products' && ['name', 'page', 'size'].includes(key)) ||
     (path === '/orders' && ['page', 'size'].includes(key)));
}
