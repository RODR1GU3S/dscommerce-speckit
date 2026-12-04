/** Ownership transitions only. Checkout outcomes and UI/focus belong to later tasks. */
import { LOGIN_ERROR } from '../api/login';
import type { LoginCredentials } from '../api/login';
import { commandCartAsOwner, createCart } from './cart';
import type { CartCommand } from './cart';
import type { Authentication, AuthenticationCandidate, AuthenticationSnapshot, CandidateResult } from './authentication';
import type { PasswordEntry } from './passwordEntry';
import { exact } from './exact';
import { belongsToOwner } from './resultGuards';
import { encodeEnvelope } from '../session/envelope';
import type { OrderAttempt, SessionCart, TabSessionEnvelope } from '../session/envelope';
import type { HydratedSession } from '../session/hydrate';
import type { SessionStorage } from '../session/storage';

export interface IdentityNotice {
  readonly kind: 'DISCARD_CART';
  readonly discardCart: true;
  readonly doesNotUndoSend: boolean;
}
export interface IdentityState {
  readonly envelope: TabSessionEnvelope;
  readonly authentication: AuthenticationSnapshot;
  readonly candidate: AuthenticationCandidate | null;
  readonly notice: IdentityNotice | null;
}
const IDENTITY_ERROR = 'Não foi possível alterar o titular com segurança. O estado anterior foi mantido.';

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) && Reflect.ownKeys(value).every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return typeof key === 'string' && descriptor !== undefined && 'value' in descriptor;
  });
}
function counter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function advance(value: number): number {
  if (!counter(value) || value === Number.MAX_SAFE_INTEGER) throw new Error('IDENTITY_REVISION_EXHAUSTED');
  return value + 1;
}
function auth(value: unknown): value is AuthenticationSnapshot {
  if (!record(value) || !counter(value.authEpoch) ||
      typeof value.state !== 'string' || !['ANONYMOUS', 'AUTHENTICATED', 'EXPIRED', 'REJECTED'].includes(value.state)) return false;
  if (value.ownerSub !== null && (typeof value.ownerSub !== 'string' || !exact.parseId(value.ownerSub).ok)) return false;
  if (value.expiresAt !== null && !counter(value.expiresAt)) return false;
  return value.state === 'AUTHENTICATED'
    ? value.ownerSub !== null && typeof value.bearer === 'string' && value.bearer.length > 0 && value.expiresAt !== null
    : value.bearer === null;
}
function candidate(value: unknown): value is AuthenticationCandidate {
  return record(value) && auth({ ...value, authEpoch: 0 }) && value.state === 'AUTHENTICATED';
}
function envelopeWith(state: IdentityState, cart: SessionCart): TabSessionEnvelope {
  return Object.freeze({ ...state.envelope, revision: advance(state.envelope.revision), cart });
}
function nextAuth(state: IdentityState, next: AuthenticationCandidate | null): AuthenticationSnapshot {
  return next === null
    ? Object.freeze({ state: 'ANONYMOUS', ownerSub: null, bearer: null, expiresAt: null,
      authEpoch: advance(state.authentication.authEpoch) })
    : Object.freeze({ ...next, authEpoch: advance(state.authentication.authEpoch) });
}
function notice(state: IdentityState): IdentityNotice {
  const owner = state.envelope.cart.ownerSub ?? state.authentication.ownerSub;
  return Object.freeze({ kind: 'DISCARD_CART', discardCart: true,
    doesNotUndoSend: state.envelope.attempts.some(a => a.ownerSub === owner &&
      (a.state === 'PREPARED' || a.state === 'IN_FLIGHT' || a.state === 'UNCERTAIN')) });
}

/** Pure boundary: candidate validation here is structural, not JWT verification. */
export function reduceIdentity(input: unknown, event: unknown): IdentityState {
  try { return transition(input, event); }
  catch { throw new Error('IDENTITY_TRANSITION_REFUSED'); }
}

function transition(input: unknown, event: unknown): IdentityState {
  if (!record(input) || !encodeEnvelope(input.envelope).ok || !auth(input.authentication)) {
    throw new Error('IDENTITY_INVALID_STATE');
  }
  const state = input as unknown as IdentityState;
  if (!record(event)) return state;
  switch (event.type) {
    case 'LOGIN_CANDIDATE': {
      if (!candidate(event.candidate)) return state;
      const proposed = event.candidate;
      const cart = state.envelope.cart;
      if (cart.ownerSub !== null && cart.ownerSub !== proposed.ownerSub) {
        return Object.freeze({ ...state, candidate: proposed, notice: notice(state) });
      }
      const bound = cart.ownerSub === null && cart.lines.length > 0
        ? envelopeWith(state, Object.freeze({ ...cart, ownerSub: proposed.ownerSub, revision: advance(cart.revision) }))
        : state.envelope;
      return Object.freeze({ ...state, envelope: bound, authentication: nextAuth(state, proposed), candidate: null, notice: null });
    }
    case 'EXPIRE':
    case 'LOSE_TOKEN':
      return Object.freeze({ ...state, authentication: Object.freeze({ ...state.authentication,
        state: 'EXPIRED', bearer: null, authEpoch: advance(state.authentication.authEpoch) }), candidate: null, notice: null });
    case 'REQUEST_LOGOUT': {
      if (state.envelope.cart.ownerSub !== null || notice(state).doesNotUndoSend) {
        return Object.freeze({ ...state, candidate: null, notice: notice(state) });
      }
      return Object.freeze({ ...state, authentication: nextAuth(state, null), candidate: null, notice: null });
    }
    case 'RESOLVE_NOTICE': {
      if (state.notice === null || typeof event.accept !== 'boolean') return state;
      if (!event.accept) return Object.freeze({ ...state, candidate: null, notice: null });
      if (typeof event.newCartId !== 'string' || event.newCartId.length === 0 ||
          event.newCartId === state.envelope.cart.cartId || state.envelope.attempts.some(a => a.cartId === event.newCartId)) return state;
      const empty = Object.freeze({ ...createCart(event.newCartId), warnings: Object.freeze([]) });
      return Object.freeze({ ...state, envelope: envelopeWith(state, empty),
        authentication: nextAuth(state, state.candidate), candidate: null, notice: null });
    }
    case 'ADD': {
      if (state.notice !== null) return state;
      const result = commandCartAsOwner(state.envelope.cart,
        { kind: 'add', product: event.product, quantity: event.quantity } as CartCommand, state.authentication);
      if (!result.ok || result.cart === state.envelope.cart) return state;
      return Object.freeze({ ...state, envelope: envelopeWith(state,
        Object.freeze({ ...result.cart, warnings: state.envelope.cart.warnings })) });
    }
    default: return state;
  }
}

export interface IdentitySnapshot {
  readonly envelope: TabSessionEnvelope;
  readonly authentication: AuthenticationSnapshot;
  readonly candidateSub: string | null;
  readonly notice: IdentityNotice | null;
  readonly canSubmit: boolean;
  readonly needsLogin: boolean;
  readonly error: string | null;
  readonly blocked: boolean;
}
export interface IdentityProjection {
  readonly cart: SessionCart | null;
  readonly attempts: readonly OrderAttempt[];
  readonly knownResult: { readonly kind: 'CONFIRMED'; readonly order: Extract<OrderAttempt, { state: 'CONFIRMED' }>['confirmation'] } | null;
}
export interface Identity {
  login(credentials: LoginCredentials): Promise<void>;
  submitLogin(input: { readonly name: string; readonly entry: PasswordEntry }): Promise<void>;
  command(command: CartCommand): void;
  requestLogout(): void;
  resolveNotice(accept: boolean): void;
  /** Navigation intent only; never calls checkout or orders. */
  confirm(): { readonly kind: 'AUTHENTICATION_REQUIRED'; readonly route: '/#/login' } | { readonly kind: 'CHECKOUT_REQUIRED' } | { readonly kind: 'BLOCKED' };
  snapshot(): IdentitySnapshot;
  project(): IdentityProjection;
}

export function createIdentity({ session, storage, authentication, newCartId }: {
  readonly session: HydratedSession; readonly storage: SessionStorage;
  readonly authentication: Authentication; readonly newCartId: () => string;
}): Identity {
  if (session.kind !== 'ready' || !encodeEnvelope(session.envelope).ok) throw new Error('IDENTITY_SESSION_REQUIRED');
  let current: IdentityState = Object.freeze({ envelope: session.envelope,
    authentication: authentication.snapshot(), candidate: null, notice: null });
  let error: string | null = null;
  let blocked = false;
  let preparing = false;
  let generation = 0;
  let durable = false;

  function cancel(): void {
    generation++;
    preparing = false;
    authentication.cancel();
    current = Object.freeze({ ...current, candidate: null, notice: null });
  }
  function sync(): void {
    const read = storage.read();
    if (read.kind === 'blocked') { blocked = true; error = IDENTITY_ERROR; }
    else if (read.kind === 'empty' && durable) { blocked = true; error = IDENTITY_ERROR; }
    else if (read.kind === 'ready') {
      durable = true;
      if (read.envelope.sessionId !== current.envelope.sessionId || read.envelope.revision < current.envelope.revision) {
        blocked = true; error = IDENTITY_ERROR;
      } else if (read.envelope.revision > current.envelope.revision) {
        // Another coordinator/checkout may have advanced the same tab envelope.
        cancel();
        current = Object.freeze({ ...current, envelope: read.envelope });
      }
    }
    current = Object.freeze({ ...current, authentication: authentication.snapshot() });
  }
  function persist(next: IdentityState): boolean {
    if (next.envelope === current.envelope) return true;
    const saved = storage.write(next.envelope);
    if (!saved.ok) { blocked = true; error = IDENTITY_ERROR; return false; }
    durable = true;
    return true;
  }
  function snapshot(): IdentitySnapshot {
    sync();
    const a = current.authentication;
    const usable = a.state === 'AUTHENTICATED' && a.bearer !== null && a.ownerSub !== null &&
      current.envelope.cart.ownerSub === a.ownerSub;
    return Object.freeze({ envelope: current.envelope, authentication: a,
      candidateSub: current.candidate?.ownerSub ?? null, notice: current.notice,
      canSubmit: usable && current.envelope.cart.lines.length > 0 && !blocked && !preparing && current.notice === null && error === null,
      needsLogin: !usable, error, blocked });
  }
  async function receive(prepare: () => Promise<CandidateResult>): Promise<void> {
    sync();
    if (blocked) return;
    cancel();
    error = null;
    preparing = true;
    const request = generation;
    try {
      const result = await prepare();
      sync();
      if (request !== generation) return;
      preparing = false;
      if (blocked) { authentication.cancel(); error = IDENTITY_ERROR; return; }
      if (!result.ok) { error = result.error; return; }
      const next = reduceIdentity(current, { type: 'LOGIN_CANDIDATE', candidate: result.candidate });
      if (next.notice !== null) { current = next; return; }
      // The synchronous persistence gate runs only for a still-valid candidate.
      if (!authentication.commit(result.candidate, () => persist(next))) { error = LOGIN_ERROR; return; }
      current = Object.freeze({ ...next, authentication: authentication.snapshot() });
    } catch { preparing = false; error = IDENTITY_ERROR; }
  }
  return Object.freeze({
    snapshot,
    login: (credentials: LoginCredentials) => receive(() => authentication.prepare(credentials)),
    async submitLogin(input: { readonly name: string; readonly entry: PasswordEntry }) {
      try { await receive(() => authentication.prepareEntry(input)); }
      finally { input.entry.clear(); }
    },
    command(command: CartCommand): void {
      try {
        sync();
        if (blocked || current.notice !== null || preparing) return;
        const result = commandCartAsOwner(current.envelope.cart, command, current.authentication);
        if (!result.ok) { error = result.error; return; }
        if (result.cart === current.envelope.cart) return;
        const next = Object.freeze({ ...current, envelope: envelopeWith(current,
          Object.freeze({ ...result.cart, warnings: current.envelope.cart.warnings })) });
        if (persist(next)) { current = next; error = null; }
      } catch { error = IDENTITY_ERROR; }
    },
    requestLogout(): void {
      try {
        sync(); if (blocked) return;
        cancel(); error = null;
        const next = reduceIdentity(current, { type: 'REQUEST_LOGOUT' });
        if (next.notice === null) { authentication.logout(); current = Object.freeze({ ...next, authentication: authentication.snapshot() }); }
        else current = next;
      } catch { error = IDENTITY_ERROR; }
    },
    resolveNotice(accept: boolean): void {
      try {
        sync(); if (blocked || current.notice === null) return;
        if (!accept) { cancel(); error = null; return; }
        const proposed = current.candidate;
        const next = reduceIdentity(current, { type: 'RESOLVE_NOTICE', accept: true, newCartId: newCartId() });
        if (next.notice !== null) { error = IDENTITY_ERROR; return; }
        if (proposed !== null) {
          if (!authentication.commit(proposed, () => persist(next))) { cancel(); error = LOGIN_ERROR; return; }
        } else {
          if (!persist(next)) return;
          authentication.logout();
        }
        generation++;
        current = Object.freeze({ ...next, authentication: authentication.snapshot() });
        error = null;
      } catch { error = IDENTITY_ERROR; }
    },
    confirm(): ReturnType<Identity['confirm']> {
      const state = snapshot();
      if (state.blocked || preparing || state.notice !== null) return { kind: 'BLOCKED' };
      return state.needsLogin ? { kind: 'AUTHENTICATION_REQUIRED', route: '/#/login' } : { kind: 'CHECKOUT_REQUIRED' };
    },
    project(): IdentityProjection {
      const state = snapshot(), a = state.authentication;
      const owner = a.state === 'AUTHENTICATED' && a.bearer !== null ? a.ownerSub : null;
      const attempts = state.envelope.attempts.filter(record => belongsToOwner(record, owner));
      const confirmed = attempts.filter((record): record is Extract<OrderAttempt, { state: 'CONFIRMED' }> => record.state === 'CONFIRMED').at(-1);
      return Object.freeze({ cart: a.ownerSub === null || state.envelope.cart.ownerSub === null || state.envelope.cart.ownerSub === a.ownerSub
        ? state.envelope.cart : null, attempts: Object.freeze(attempts),
      knownResult: confirmed ? Object.freeze({ kind: 'CONFIRMED', order: confirmed.confirmation }) : null });
    },
  });
}
