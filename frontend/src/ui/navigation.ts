/** Fragment navigation only: no transport, authentication or session effects. */
import { exact } from '../domain/exact';
import type { CanonicalId, Page, Size } from '../domain/types';

export type Route =
  | { readonly kind: 'catalog'; readonly name?: string; readonly page?: Page; readonly size?: Size }
  | { readonly kind: 'product'; readonly productId: CanonicalId }
  | { readonly kind: 'cart' }
  | { readonly kind: 'login' }
  | { readonly kind: 'confirmation'; readonly localAttemptId: string };

export interface Navigation {
  readonly route: Route;
  readonly href: string;
  readonly recovered: boolean;
}

const CATALOG = '#/catalog';

function localKey(text: string): boolean {
  // URL-safe opaque local key, with no meaning as a remote order identifier.
  return typeof text === 'string' && /^[A-Za-z0-9_~.-]+$/.exec(text)?.[0] === text;
}

/** Serialize only public selection fields or the local confirmation key. */
export function routeHref(route: Route): string {
  switch (route.kind) {
    case 'catalog': {
      const query = new URLSearchParams();
      if (route.name !== undefined) query.append('name', route.name);
      if (route.page !== undefined) {
        if (!exact.parsePage(String(route.page)).ok) return CATALOG;
        query.append('page', String(route.page));
      }
      if (route.size !== undefined) {
        if (!exact.parseSize(String(route.size)).ok) return CATALOG;
        query.append('size', String(route.size));
      }
      const suffix = query.toString();
      return CATALOG + (suffix === '' ? '' : '?' + suffix);
    }
    case 'product':
      return exact.parseId(route.productId).ok ? '#/products/' + route.productId : CATALOG;
    case 'cart': return '#/cart';
    case 'login': return '#/login';
    case 'confirmation':
      return localKey(route.localAttemptId) ? '#/confirmation/' + route.localAttemptId : CATALOG;
  }
}

/** Invalid addresses recover to the catalogue without echoing their contents. */
export function parseNavigation(hash: string): Navigation {
  const fallback = (): Navigation => ({ route: { kind: 'catalog' }, href: CATALOG, recovered: true });
  const accept = (route: Route): Navigation => ({ route, href: routeHref(route), recovered: false });
  if (hash === '' || hash === '#') return accept({ kind: 'catalog' });
  if (!hash.startsWith('#/') || hash.includes('#', 1)) return fallback();
  const queryStart = hash.indexOf('?');
  const path = queryStart < 0 ? hash.slice(1) : hash.slice(1, queryStart);
  const query = new URLSearchParams(queryStart < 0 ? '' : hash.slice(queryStart + 1));

  if (path === '/catalog') {
    const seen = new Set<string>();
    for (const key of query.keys()) {
      if (!['name', 'page', 'size'].includes(key) || seen.has(key)) return fallback();
      seen.add(key);
    }
    const name = query.get('name');
    const pageText = query.get('page');
    const sizeText = query.get('size');
    const page = pageText === null ? null : exact.parsePage(pageText);
    const size = sizeText === null ? null : exact.parseSize(sizeText);
    if ((page !== null && !page.ok) || (size !== null && !size.ok)) return fallback();
    return accept({
      kind: 'catalog',
      ...(name !== null ? { name } : {}),
      ...(page?.ok ? { page: page.value } : {}),
      ...(size?.ok ? { size: size.value } : {}),
    });
  }

  if (query.size !== 0) return fallback();
  if (path === '/cart') return accept({ kind: 'cart' });
  if (path === '/login') return accept({ kind: 'login' });
  if (path.startsWith('/products/')) {
    const id = exact.parseId(path.slice('/products/'.length));
    return id.ok ? accept({ kind: 'product', productId: id.value }) : fallback();
  }
  if (path.startsWith('/confirmation/')) {
    const key = path.slice('/confirmation/'.length);
    return localKey(key) ? accept({ kind: 'confirmation', localAttemptId: key }) : fallback();
  }
  return fallback();
}

export function currentNavigation(): Navigation {
  return parseNavigation(window.location.hash);
}

/** Replace this entry only; never carry an unrecognized search or history state. */
export function canonicalizeNavigation(navigation: Navigation): void {
  if (window.location.hash !== navigation.href || window.location.search !== '') {
    window.history.replaceState(null, '', window.location.pathname + navigation.href);
  }
}

export function subscribeNavigation(listener: () => void): () => void {
  // Apply the independent-tab policy before the browser follows a UI link,
  // including keyboard clicks and middle-button navigation. No storage copying.
  const protectTab = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    if (!(link instanceof HTMLAnchorElement)) return;
    link.relList.remove('opener');
    link.relList.add('noopener');
  };
  document.addEventListener('click', protectTab, true);
  document.addEventListener('auxclick', protectTab, true);
  window.addEventListener('hashchange', listener);
  window.addEventListener('popstate', listener);
  return () => {
    document.removeEventListener('click', protectTab, true);
    document.removeEventListener('auxclick', protectTab, true);
    window.removeEventListener('hashchange', listener);
    window.removeEventListener('popstate', listener);
  };
}
