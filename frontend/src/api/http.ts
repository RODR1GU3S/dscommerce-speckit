/** HTTP transport only. DTO validation and purchase decisions remain in the domain. */
import { apiBase, isApiOperation, isApiQueryKey } from './config';
import type { ExactFoundation } from '../domain/exact';

export interface HttpResponsePort {
  readonly status: number;
  readonly redirected: boolean;
  readonly headers: Pick<Headers, 'get'>;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export type FetchPort = (url: string, init: RequestInit) => Promise<HttpResponsePort>;

export interface HttpOptions {
  /** Same-origin loopback frontend origin only, without path, query or fragment. */
  readonly origin: string;
  /** Runtime input must be validated as empty or /api, without fallback discovery. */
  readonly context: string;
  readonly fetch: FetchPort;
  readonly codec: Pick<ExactFoundation, 'parseJson'>;
}

export interface HttpRequest {
  readonly method: 'GET' | 'POST';
  /** Existing API path, relative to context; never an absolute URL or an image URL. */
  readonly path: string;
  /** Raw query pairs, encoded once. No credential belongs in a query. */
  readonly query?: readonly (readonly [string, string])[];
  /** Already serialized JSON, not an object to coerce/stringify again. */
  readonly body?: string;
  /** Memory-only candidate; usable only for the existing protected order routes. */
  readonly accessToken?: string;
  readonly signal?: AbortSignal;
}

export type HttpFailureReason = 'configuration' | 'transport' | 'invalid-response';

export type HttpResult =
  | { readonly kind: 'json'; readonly status: number; readonly path: string; readonly value: unknown }
  | {
    readonly kind: 'failure';
    readonly reason: HttpFailureReason;
    readonly status: number | null;
    readonly path: string | null;
  };

export interface HttpClient {
  /**
   * One fetch at most; credentials omit and redirect error.
   * Text goes to the injected lossless codec; response.json is never used.
   * A parsed HTTP error is transport data, not proof of rejection/rollback.
   * Domain DTO/error-envelope validation and checkout classification are later gates.
   */
  request(request: HttpRequest): Promise<HttpResult>;
  /** One identity per GET; selection/currentness policy belongs to its caller. */
  read(request: Omit<HttpRequest, 'method' | 'body'>): HttpRead;
}

export interface HttpRead {
  /** Opaque, document-local identity, never serialized or sent to the backend. */
  readonly generation: symbol;
  readonly result: Promise<HttpResult>;
}

export type HttpCreation =
  | { readonly ok: true; readonly client: HttpClient }
  | { readonly ok: false; readonly reason: 'configuration' };

function failure(reason: HttpFailureReason, status: number | null, path: string | null): HttpResult {
  // Never retain the exception, response text, headers, query, token or login body.
  return { kind: 'failure', reason, status, path };
}

export function createHttpClient(options: HttpOptions): HttpCreation {
  const base = apiBase(options.origin, options.context);
  if (base === null || typeof options.fetch !== 'function' || typeof options.codec?.parseJson !== 'function') {
    return { ok: false, reason: 'configuration' };
  }
  // Capture configuration once; later mutation cannot move an existing client.
  const { origin, context } = base;
  const fetch = options.fetch;
  const parseJson = options.codec.parseJson.bind(options.codec);

  async function request(specification: HttpRequest): Promise<HttpResult> {
    let url: URL;
    let init: RequestInit;
    let path: string;
    try {
      const { method, body, signal, accessToken } = specification;
      const route = specification.path;
      if (!isApiOperation(method, route) ||
          (body !== undefined && (method !== 'POST' || typeof body !== 'string'))) {
        return failure('configuration', null, null);
      }
      path = context + route;
      url = new URL(path, origin);
      if (specification.query !== undefined) {
        if (!Array.isArray(specification.query)) return failure('configuration', null, null);
        for (const pair of specification.query) {
          if (!Array.isArray(pair) || pair.length !== 2 ||
              typeof pair[0] !== 'string' || typeof pair[1] !== 'string' ||
              !isApiQueryKey(method, route, pair[0])) return failure('configuration', null, null);
          // Raw pairs go through URLSearchParams once, without trimming/decoding.
          url.searchParams.append(pair[0], pair[1]);
        }
      }
      const headers = new Headers({ Accept: 'application/json' });
      if (method === 'POST') headers.set('Content-Type', 'application/json');
      if ((route === '/orders' || route.startsWith('/orders/')) && accessToken !== undefined) {
        // Only header-safe Bearer text; JWT identity/expiry verification is later.
        if (typeof accessToken !== 'string' || !/^[A-Za-z0-9._~+/-]+=*$/.test(accessToken) ||
            /[\r\n]/.test(accessToken)) return failure('configuration', null, null);
        headers.set('Authorization', 'Bearer ' + accessToken);
      }
      init = { method, headers, credentials: 'omit', redirect: 'error' };
      if (body !== undefined) init.body = body;
      if (signal !== undefined) init.signal = signal;
    } catch {
      return failure('configuration', null, null);
    }

    let response: HttpResponsePort;
    try {
      // Exactly one call: no interceptor, timer, fallback, redirect or retry.
      response = await fetch(url.href, init);
    } catch {
      return failure('transport', null, path);
    }

    let status: number | null = null;
    try {
      if (!Number.isInteger(response.status) || response.status < 200 || response.status > 599) {
        return failure('invalid-response', null, path);
      }
      status = response.status;
      const contentType = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
      if (response.redirected || (status >= 300 && status < 400) || contentType !== 'application/json') {
        return failure('invalid-response', status, path);
      }
      const text = await response.text();
      const decoded = parseJson(text);
      if (!decoded.ok) return failure('invalid-response', status, path);
      // Errors remain unmodified data, including a possibly mismatching body.path.
      return { kind: 'json', status, path, value: decoded.value };
    } catch {
      return failure('invalid-response', status, path);
    }
  }

  return {
    ok: true,
    client: {
      request,
      read(specification) {
        // Independent handles support concurrent catalogue/detail/preflight reads.
        // No global latest request can invalidate another selection or a POST.
        return Object.freeze({ generation: Symbol(), result: request({ ...specification, method: 'GET' }) });
      },
    },
  };
}
