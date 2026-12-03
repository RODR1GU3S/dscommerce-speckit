/** Public product DTO adaptation; transport/JSON precision stay in T008/T009. */
import { exact } from '../domain/exact';
import { EXACT_LIMITS } from '../domain/types';
import type { CanonicalId, Page, Size, TotalElements } from '../domain/types';
import type { HttpClient, HttpResult } from './http';

export interface ProductPrice {
  readonly lexeme: string;
  readonly cents: bigint | null;
  readonly eligible: boolean;
}

export interface CatalogProduct {
  readonly id: CanonicalId;
  readonly name: string;
  readonly image: string;
  readonly price: ProductPrice;
}

export interface ProductDetail extends CatalogProduct {
  readonly description: string;
  readonly categories: readonly string[];
}

export interface CatalogSelection {
  readonly name?: string;
  readonly page?: number;
  readonly size?: number;
}

export interface CatalogPage {
  readonly content: readonly CatalogProduct[];
  readonly page: Page;
  readonly size: Size;
  readonly totalElements: TotalElements;
  readonly totalPages: Page;
}

export type ProductFailure = { readonly kind: 'failure' };
export type CatalogResult = { readonly kind: 'page'; readonly page: CatalogPage } | ProductFailure;
export type DetailResult =
  | { readonly kind: 'product'; readonly product: ProductDetail }
  | { readonly kind: 'not-found' }
  | ProductFailure;

export interface ProductReadOptions {
  readonly signal?: AbortSignal;
}

export interface ProductsClient {
  list(selection?: CatalogSelection, options?: ProductReadOptions): Promise<CatalogResult>;
  detail(id: string, options?: ProductReadOptions): Promise<DetailResult>;
}

const failure = (): ProductFailure => Object.freeze({ kind: 'failure' });
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

function hasOnly(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function product(value: unknown): CatalogProduct | null {
  if (!record(value) || !text(value.name) || !text(value.image)) return null;
  const idToken = exact.numberLexeme(value.id);
  const priceToken = exact.numberLexeme(value.price);
  if (!idToken.ok || !priceToken.ok) return null;
  const id = exact.parseId(idToken.value);
  if (!id.ok) return null;
  const cents = exact.decimalToCents(priceToken.value);
  // Signed/zero/fractional-cent/large observations remain readable. Eligibility
  // is separate from DTO readability and never rounds or regularizes a price.
  const price: ProductPrice = Object.freeze({
    lexeme: priceToken.value,
    cents: cents.ok ? cents.value : null,
    eligible: cents.ok && cents.value > 0n && cents.value <= EXACT_LIMITS.moneyMaxCents,
  });
  return Object.freeze({ id: id.value, name: value.name, image: value.image, price });
}

function detailProduct(value: unknown, expectedId: CanonicalId): ProductDetail | null {
  const base = product(value);
  if (base === null || base.id !== expectedId || !record(value) || !text(value.description) ||
      !Array.isArray(value.categories) || !value.categories.every(text)) return null;
  const categories: string[] = value.categories;
  // The detail contract promises unique names: refuse malformed duplicates,
  // rather than silently repairing the response or imposing write-time rules.
  if (new Set(categories).size !== categories.length) return null;
  return Object.freeze({ ...base, description: value.description, categories: Object.freeze([...categories]) });
}

function pageProduct(value: unknown): CatalogProduct | null {
  if (!record(value) || !hasOnly(value, ['id', 'name', 'image', 'price'])) return null;
  return product(value);
}

function catalogPage(value: unknown, requestedPage: Page, requestedSize: Size): CatalogPage | null {
  if (!record(value) || !hasOnly(value, ['content', 'page', 'size', 'totalElements', 'totalPages']) ||
      !Array.isArray(value.content)) return null;
  const pageToken = exact.numberLexeme(value.page);
  const sizeToken = exact.numberLexeme(value.size);
  const totalToken = exact.numberLexeme(value.totalElements);
  const pagesToken = exact.numberLexeme(value.totalPages);
  if (!pageToken.ok || !sizeToken.ok || !totalToken.ok || !pagesToken.ok) return null;
  const page = exact.parsePage(pageToken.value);
  const size = exact.parseSize(sizeToken.value);
  const total = exact.parseTotalElements(totalToken.value);
  const pages = exact.parsePage(pagesToken.value);
  if (!page.ok || !size.ok || !total.ok || !pages.ok ||
      page.value !== requestedPage || size.value !== requestedSize) return null;
  const content: CatalogProduct[] = [];
  for (const item of value.content) {
    const decoded = pageProduct(item);
    if (decoded === null) return null;
    content.push(decoded);
  }
  // Keep server order, totals and out-of-range empty pages; never recompute,
  // sort, filter, deduplicate or clamp using this page's finite contents.
  return Object.freeze({ content: Object.freeze(content), page: page.value, size: size.value,
    totalElements: total.value, totalPages: pages.value });
}

function externalPath(result: Extract<HttpResult, { kind: 'json' }>, route: string): boolean {
  return result.path === route || result.path === '/api' + route;
}

function missingDetail(result: Extract<HttpResult, { kind: 'json' }>, route: string): boolean {
  if (result.status !== 404 || !externalPath(result, route) || !record(result.value)) return false;
  const value = result.value;
  const status = exact.numberLexeme(value.status);
  return status.ok && status.value === '404' && value.error === 'Not Found' &&
    value.message === 'Product not found' && value.path === result.path;
}

export function createProducts(http: HttpClient): ProductsClient {
  return Object.freeze({
    async list(selection: CatalogSelection = {}, options: ProductReadOptions = {}): Promise<CatalogResult> {
      try {
        // Capture raw selection before awaiting. Only bounded integers pass to
        // native numbers; name stays literal, including external whitespace.
        const { name, page = 0, size = 12 } = selection;
        if ((name !== undefined && typeof name !== 'string') || typeof page !== 'number' ||
            typeof size !== 'number' || Object.is(page, -0) || Object.is(size, -0)) return failure();
        const validPage = exact.parsePage(String(page));
        const validSize = exact.parseSize(String(size));
        if (!validPage.ok || !validSize.ok) return failure();
        const query: (readonly [string, string])[] = [['page', String(validPage.value)], ['size', String(validSize.value)]];
        if (name !== undefined) query.push(['name', name]);
        const result = await http.read({ path: '/products', query,
          ...(options.signal !== undefined ? { signal: options.signal } : {}) }).result;
        if (result.kind !== 'json' || result.status !== 200 || !externalPath(result, '/products')) return failure();
        const pageValue = catalogPage(result.value, validPage.value, validSize.value);
        return pageValue === null ? failure() : Object.freeze({ kind: 'page', page: pageValue });
      } catch {
        // No exception, original response, query or partial DTO escapes.
        return failure();
      }
    },
    async detail(id: string, options: ProductReadOptions = {}): Promise<DetailResult> {
      try {
        const canonicalId = exact.parseId(id);
        if (!canonicalId.ok) return failure();
        const route = '/products/' + canonicalId.value;
        const result = await http.read({ path: route,
          ...(options.signal !== undefined ? { signal: options.signal } : {}) }).result;
        if (result.kind !== 'json' || !externalPath(result, route)) return failure();
        if (missingDetail(result, route)) return Object.freeze({ kind: 'not-found' });
        if (result.status !== 200) return failure();
        const decoded = detailProduct(result.value, canonicalId.value);
        return decoded === null ? failure() : Object.freeze({ kind: 'product', product: decoded });
      } catch {
        return failure();
      }
    },
  });
}
