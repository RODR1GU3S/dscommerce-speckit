/** Memory-only authentication. Decoding claims does not verify or authorize them. */
import { LOGIN_ERROR } from '../api/login';
import type { LoginApi, LoginCredentials } from '../api/login';
import { exact } from './exact';
import type { AccountId } from './types';
import type { PasswordEntry } from './passwordEntry';

export interface AuthenticationSnapshot {
  readonly state: 'ANONYMOUS' | 'AUTHENTICATED' | 'EXPIRED' | 'REJECTED';
  readonly ownerSub: AccountId | null;
  readonly bearer: string | null;
  readonly expiresAt: number | null;
  readonly authEpoch: number;
}

export interface AuthenticationCandidate {
  readonly state: 'AUTHENTICATED';
  readonly ownerSub: AccountId;
  readonly bearer: string;
  readonly expiresAt: number;
}

export type CandidateResult =
  | { readonly ok: true; readonly candidate: AuthenticationCandidate }
  | { readonly ok: false; readonly error: string };

export interface Authentication {
  /** Shared clock for pre-send expiry checks; never substitute a second clock. */
  now(): number | null;
  /** Convenience for a caller that has already resolved any owner-change policy. */
  login(credentials: LoginCredentials): Promise<void>;
  /** Preparation never replaces the committed account, even on a failed B login. */
  prepare(credentials: LoginCredentials): Promise<CandidateResult>;
  prepareEntry(input: { readonly name: string; readonly entry: PasswordEntry }): Promise<CandidateResult>;
  /** Only a fresh candidate issued by this instance can be committed, once. */
  commit(candidate: AuthenticationCandidate, beforeCommit?: () => boolean): boolean;
  cancel(): void;
  logout(): void;
  /** An order response must carry the epoch it used; old A cannot invalidate B. */
  observeStatus(status: number, authEpoch: number): void;
  snapshot(): AuthenticationSnapshot;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function base64url(segment: string): boolean {
  return /^[A-Za-z0-9_-]+$/.exec(segment)?.[0] === segment && segment.length % 4 !== 1;
}

function decodeSegment(segment: string): unknown {
  // Canonical, unpadded base64url only. atob alone accepts whitespace/variants.
  if (!base64url(segment)) return null;
  const binary = atob(segment.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - segment.length % 4) % 4));
  if (btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') !== segment) return null;
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    .decode(Uint8Array.from(binary, character => character.charCodeAt(0)));
  const parsed = exact.parseJson(text);
  return parsed.ok ? parsed.value : null;
}

function numericDate(value: unknown): number | null {
  const lexeme = exact.numberLexeme(value);
  if (!lexeme.ok) return null;
  const milliseconds = Number(lexeme.value) * 1000;
  return Number.isSafeInteger(milliseconds) && milliseconds >= 0 ? milliseconds : null;
}

function candidateFrom(bearer: string, now: number): AuthenticationCandidate | null {
  try {
    const parts = bearer.split('.');
    if (parts.length !== 3 || parts.some(part => !base64url(part))) return null;
    const header = decodeSegment(parts[0]!);
    const claims = decodeSegment(parts[1]!);
    if (!record(header) || header.alg !== 'HS256' ||
        (header.typ !== undefined && header.typ !== 'JWT') || !record(claims) || typeof claims.sub !== 'string') return null;
    const sub = exact.parseId(claims.sub);
    const issuedAt = numericDate(claims.iat), expiresAt = numericDate(claims.exp);
    if (!sub.ok || issuedAt === null || expiresAt === null ||
        issuedAt > now || expiresAt <= now || expiresAt <= issuedAt) return null;
    if (claims.nbf !== undefined) {
      const notBefore = numericDate(claims.nbf);
      if (notBefore === null || notBefore > now || notBefore >= expiresAt) return null;
    }
    // Ignore name/roles: exact subject is the continuity key, server guards authorize.
    return Object.freeze({ state: 'AUTHENTICATED', ownerSub: sub.value, bearer, expiresAt });
  } catch {
    return null;
  }
}

export function createAuthentication({ login: api, now }: {
  readonly login: LoginApi; readonly now: () => number;
}): Authentication {
  let current: AuthenticationSnapshot = Object.freeze({ state: 'ANONYMOUS', ownerSub: null,
    bearer: null, expiresAt: null, authEpoch: 0 });
  let generation = 0;
  let candidates = new WeakMap<AuthenticationCandidate, number>();
  const failed = (): CandidateResult => ({ ok: false, error: LOGIN_ERROR });
  const clock = (): number | null => {
    try { const value = now(); return Number.isSafeInteger(value) && value >= 0 ? value : null; }
    catch { return null; }
  };
  function cancel(): void { generation++; candidates = new WeakMap(); }
  function snapshot(): AuthenticationSnapshot {
    const time = clock();
    if (current.bearer !== null && (time === null || current.expiresAt === null || time >= current.expiresAt)) {
      current = Object.freeze({ ...current, state: 'EXPIRED', bearer: null, authEpoch: current.authEpoch + 1 });
    }
    return current;
  }
  async function prepare(credentials: LoginCredentials): Promise<CandidateResult> {
    cancel();
    const requestGeneration = generation;
    try {
      const result = await api.login(credentials);
      if (requestGeneration !== generation || !result.ok) return failed();
      const time = clock();
      const candidate = time === null ? null : candidateFrom(result.bearer, time);
      if (candidate === null) return failed();
      candidates.set(candidate, requestGeneration);
      return { ok: true, candidate };
    } catch { return failed(); }
  }
  function commit(candidate: AuthenticationCandidate, beforeCommit?: () => boolean): boolean {
    const time = clock();
    if (!candidate || candidates.get(candidate) !== generation || time === null ||
        candidateFrom(candidate.bearer, time) === null) return false;
    const epoch = snapshot().authEpoch + 1;
    // T036: a trusted synchronous persistence gate. Refusal leaves A unchanged;
    // an expired/cancelled candidate never reaches the write. No async gap here.
    if (beforeCommit !== undefined) {
      try { if (beforeCommit() !== true) return false; }
      catch { return false; }
    }
    cancel();
    current = Object.freeze({ ...candidate, authEpoch: epoch });
    return true;
  }
  return {
    now: clock, prepare, commit, cancel, snapshot,
    async prepareEntry({ name, entry }) {
      try {
        // Clear immediately after reading; do not retain field buffers across HTTP.
        const decoded = entry.read();
        entry.clear();
        if (!decoded.ok) { cancel(); return { ok: false, error: decoded.error }; }
        return await prepare({ name, password: decoded.value });
      } catch {
        cancel();
        try { entry.clear(); } catch { /* No exception operands leave this boundary. */ }
        return failed();
      }
    },
    async login(credentials) {
      const pending = prepare(credentials);
      const requestGeneration = generation;
      const result = await pending;
      if (requestGeneration !== generation) return;
      if (result.ok) { commit(result.candidate); return; }
      if (snapshot().ownerSub === null) current = Object.freeze({ ...current, state: 'REJECTED' });
    },
    logout() {
      cancel();
      current = Object.freeze({ state: 'ANONYMOUS', ownerSub: null, bearer: null,
        expiresAt: null, authEpoch: current.authEpoch + 1 });
    },
    observeStatus(status, authEpoch) {
      // 403 is a refusal, not credential loss; no cart, network or retry effect here.
      if (status !== 401 || authEpoch !== current.authEpoch) return;
      cancel();
      current = Object.freeze({ ...current, state: 'REJECTED', bearer: null, authEpoch: current.authEpoch + 1 });
    },
  };
}
