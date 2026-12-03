/** Pure attempt preparation and recovery. */
import { exact } from './exact';
import { calculateCartAmounts } from './cart';
import { decodeEnvelope, encodeEnvelope, SCHEMA_VERSION } from '../session/envelope';
import type { OrderAttempt } from '../session/envelope';
import type { ExactResult } from './types';

export type PreparedAttempt = OrderAttempt & { readonly state: 'PREPARED' };

export function resumeAttempt(attempt: OrderAttempt, _newDocumentId: string): OrderAttempt {
  if (attempt.state === 'CONFIRMED' || attempt.state === 'REJECTED') return attempt;
  // The document that initiated the attempt remains part of its identity.
  return Object.freeze({ ...attempt, state: 'UNCERTAIN' as const,
    warnings: Object.freeze(['OUTCOME_UNKNOWN'] as const),
    snapshot: Object.freeze({ ...attempt.snapshot,
      items: Object.freeze(attempt.snapshot.items.map(item => Object.freeze({ ...item }))) }) });
}

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) && Reflect.ownKeys(value).every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return typeof key === 'string' && descriptor !== undefined && 'value' in descriptor;
  });
}
function counter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}
function text(value: unknown): value is string { return typeof value === 'string' && value.length > 0; }

/** No clock, credential decoding, I/O or mutation of the supplied cart/authentication. */
export function prepareAttempt(input: unknown): ExactResult<PreparedAttempt> {
  try {
    if (!record(input) || !text(input.attemptId) || !text(input.documentId) || !counter(input.now) ||
        !record(input.authentication)) return { ok: false };
    const auth = input.authentication;
    if (auth.state !== 'AUTHENTICATED' || !counter(auth.authEpoch) || !counter(auth.expiresAt) ||
        auth.expiresAt <= input.now || !text(auth.ownerSub) || !exact.parseId(auth.ownerSub).ok ||
        !text(auth.bearer) || /^[A-Za-z0-9._~+/-]+=*$/.exec(auth.bearer)?.[0] !== auth.bearer) return { ok: false };
    // Reuse the session's strict cart boundary, including duplicate IDs, exact
    // price observations and quantities. This temporary value never reaches I/O.
    const encoded = encodeEnvelope({ schemaVersion: SCHEMA_VERSION, sessionId: 'attempt-validation', revision: 0,
      recovery: 'READY', cart: input.cart, attempts: [] });
    if (!encoded.ok) return { ok: false };
    const decoded = decodeEnvelope(encoded.value);
    if (!decoded.ok) return { ok: false };
    const cart = decoded.value.cart;
    if (cart.ownerSub !== auth.ownerSub || cart.lines.length === 0 ||
        cart.lines.some(line => !line.price.eligible || line.price.cents === null) || calculateCartAmounts(cart.lines).total === null) {
      return { ok: false };
    }
    const items = cart.lines.map(line => {
      if (line.price.cents === null) throw new Error('ATTEMPT_PRICE_REQUIRED');
      return Object.freeze({ productId: line.productId, quantity: line.quantity, name: line.name,
        unitPrice: exact.formatCents(line.price.cents) });
    });
    return { ok: true, value: Object.freeze({ attemptId: input.attemptId, ownerSub: cart.ownerSub,
      cartId: cart.cartId, cartRevision: cart.revision, authEpoch: auth.authEpoch, documentId: input.documentId,
      state: 'PREPARED', snapshot: Object.freeze({ ownerSub: cart.ownerSub, items: Object.freeze(items) }),
      warnings: Object.freeze([]) }) };
  } catch { return { ok: false }; }
}
