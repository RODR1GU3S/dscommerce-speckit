/** Exact login transport. Password representation is decoded by PasswordEntry only. */
import type { HttpClient } from './http';

export interface LoginCredentials {
  readonly name: string;
  readonly password: string;
}

export const LOGIN_ERROR = 'Não foi possível concluir a autenticação. Confira os dados e tente novamente.';

export type LoginResult =
  | { readonly ok: true; readonly bearer: string }
  | { readonly ok: false; readonly error: string; readonly status: number | null };

export interface LoginApi {
  login(credentials: LoginCredentials): Promise<LoginResult>;
}

export function createLogin(http: HttpClient): LoginApi {
  return {
    async login(credentials) {
      try {
        const { name, password } = credentials;
        if (typeof name !== 'string' || typeof password !== 'string') {
          return { ok: false, error: LOGIN_ERROR, status: null };
        }
        // No trim, Unicode policy, historical size limit or escape interpretation.
        // JSON.stringify preserves UTF-16, including isolated surrogates and controls.
        const response = await http.request({ method: 'POST', path: '/login',
          body: JSON.stringify({ name, password }) });
        if (response.kind !== 'json' || response.status !== 200) {
          return { ok: false, error: LOGIN_ERROR, status: response.status };
        }
        const value = response.value;
        if (typeof value !== 'object' || value === null || Array.isArray(value) ||
            Object.keys(value).length !== 2 || !Object.hasOwn(value, 'accessToken') ||
            !Object.hasOwn(value, 'tokenType')) {
          return { ok: false, error: LOGIN_ERROR, status: 200 };
        }
        const dto = value as Record<string, unknown>;
        if (dto.tokenType !== 'Bearer' || typeof dto.accessToken !== 'string' || dto.accessToken === '') {
          return { ok: false, error: LOGIN_ERROR, status: 200 };
        }
        // JWT identity/time usability is checked against the injected clock in auth.
        return { ok: true, bearer: dto.accessToken };
      } catch {
        // Never propagate server bodies, parser exceptions or credential operands.
        return { ok: false, error: LOGIN_ERROR, status: null };
      }
    },
  };
}
