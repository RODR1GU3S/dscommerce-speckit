/** Untrusted tab-session boundary only; no hydration or attempt transitions. */
import { exact } from '../domain/exact';
import { EXACT_LIMITS } from '../domain/types';
import type { AccountId, CanonicalId, ExactResult, Quantity } from '../domain/types';
import type { CartLine, CartState } from '../domain/cart';
import type { ProductPrice } from '../api/products';

export const SCHEMA_VERSION = 1;
export type CartWarning = 'PREVIEW_STALE' | 'ITEM_UNAVAILABLE';
export interface SessionCart extends CartState {
  readonly warnings: readonly CartWarning[];
}
export interface AttemptItem {
  readonly productId: CanonicalId;
  readonly quantity: Quantity;
  readonly name: string;
  readonly unitPrice: string;
}
export interface ConfirmedOrder {
  readonly id: CanonicalId;
  readonly accountId: AccountId;
  readonly createdAt: string;
  readonly status: 'WAITING_PAYMENT';
  readonly items: readonly {
    readonly productId: CanonicalId;
    readonly quantity: Quantity;
    readonly unitPrice: string;
    readonly subtotal: string;
  }[];
  readonly total: string;
}
interface AttemptRecord {
  readonly attemptId: string;
  readonly ownerSub: AccountId;
  readonly cartId: string;
  readonly cartRevision: number;
  readonly authEpoch: number;
  readonly documentId: string;
  readonly snapshot: { readonly ownerSub: AccountId; readonly items: readonly AttemptItem[] };
  readonly warnings: readonly 'OUTCOME_UNKNOWN'[];
}
export type OrderAttempt = AttemptRecord & (
  | { readonly state: 'PREPARED' | 'IN_FLIGHT' | 'UNCERTAIN' | 'REJECTED' }
  | { readonly state: 'CONFIRMED'; readonly confirmation: ConfirmedOrder }
);
export interface TabSessionEnvelope {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly sessionId: string;
  readonly revision: number;
  readonly recovery: 'READY' | 'BLOCKED';
  readonly cart: SessionCart;
  readonly attempts: readonly OrderAttempt[];
}

type Mode = 'wire' | 'domain';
function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('SESSION_INVALID');
}

/** Exact own data fields: never run accessors or silently omit extra/secret keys. */
function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  requireValid(value !== null && typeof value === 'object' && !Array.isArray(value));
  const prototype: unknown = Object.getPrototypeOf(value);
  requireValid(prototype === Object.prototype || prototype === null);
  const own = Reflect.ownKeys(value);
  requireValid(own.length === keys.length && own.every((key) => typeof key === 'string' && keys.includes(key)));
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    requireValid(descriptor && 'value' in descriptor && descriptor.enumerable);
  }
  return value as Record<string, unknown>;
}
function list(value: unknown): readonly unknown[] {
  requireValid(Array.isArray(value));
  requireValid(Object.getPrototypeOf(value) === Array.prototype);
  requireValid(Reflect.ownKeys(value).length === value.length + 1);
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    requireValid(descriptor && 'value' in descriptor && descriptor.enumerable);
  }
  return value;
}
function text(value: unknown): string {
  requireValid(typeof value === 'string' && value.length > 0);
  return value;
}
function id(value: unknown): CanonicalId {
  const result = exact.parseId(text(value));
  requireValid(result.ok);
  return result.value;
}
function integer(value: unknown, mode: Mode): number {
  if (mode === 'wire') {
    const token = exact.numberLexeme(value);
    requireValid(token.ok && /^(?:0|[1-9][0-9]*)$/.exec(token.value)?.[0] === token.value);
    value = Number(token.value);
  }
  requireValid(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0));
  return value;
}
function quantity(value: unknown, mode: Mode): Quantity {
  const result = exact.parseQuantity(String(integer(value, mode)));
  requireValid(result.ok);
  return result.value;
}
function codes<T extends string>(value: unknown, allowed: readonly T[]): readonly T[] {
  const values = list(value);
  requireValid(values.every((code) => typeof code === 'string' && allowed.includes(code as T)));
  requireValid(new Set(values).size === values.length);
  return Object.freeze([...values]) as readonly T[];
}
function unique<T>(values: readonly T[], key: (value: T) => string): void {
  requireValid(new Set(values.map(key)).size === values.length);
}

function price(value: unknown, mode: Mode): ProductPrice {
  const source = fields(value, ['lexeme', 'cents', 'eligible']);
  const lexeme = text(source.lexeme);
  // Reuse the JSON-number grammar even for fractional-cent legacy observations.
  const parsed = exact.parseJson(lexeme);
  requireValid(parsed.ok);
  const token = exact.numberLexeme(parsed.value);
  requireValid(token.ok && token.value === lexeme);
  let cents = source.cents;
  if (mode === 'wire' && cents !== null) {
    requireValid(typeof cents === 'string' && /^(?:0|-?[1-9][0-9]*)$/.exec(cents)?.[0] === cents);
    cents = BigInt(cents);
  }
  requireValid(cents === null || typeof cents === 'bigint');
  const converted = exact.decimalToCents(lexeme);
  requireValid(converted.ok ? cents === converted.value : cents === null);
  const eligible = cents !== null && cents > 0n && cents <= EXACT_LIMITS.moneyMaxCents;
  requireValid(source.eligible === eligible);
  return Object.freeze({ lexeme, cents, eligible });
}
function cart(value: unknown, mode: Mode): SessionCart {
  const source = fields(value, ['cartId', 'revision', 'ownerSub', 'lines', 'warnings']);
  const lines = list(source.lines).map((value): CartLine => {
    const line = fields(value, ['productId', 'name', 'quantity', 'price']);
    return Object.freeze({ productId: id(line.productId), name: text(line.name),
      quantity: quantity(line.quantity, mode), price: price(line.price, mode) });
  });
  unique(lines, (line) => line.productId);
  return Object.freeze({ cartId: text(source.cartId), revision: integer(source.revision, mode),
    ownerSub: source.ownerSub === null ? null : id(source.ownerSub), lines: Object.freeze(lines),
    warnings: codes(source.warnings, ['PREVIEW_STALE', 'ITEM_UNAVAILABLE']) });
}
function orderMoney(value: unknown): { readonly text: string; readonly cents: bigint } {
  const original = text(value);
  const parsed = exact.parseOrderMoney(original);
  requireValid(parsed.ok);
  return { text: original, cents: parsed.value };
}
function utc(value: unknown): string {
  const original = text(value);
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/.exec(original);
  requireValid(match?.[0] === original);
  const canonical = match[1] + '.' + (match[2] ?? '').padEnd(3, '0') + 'Z';
  const milliseconds = Date.parse(original);
  requireValid(Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === canonical);
  return original;
}
function confirmation(value: unknown, owner: AccountId, snapshot: readonly AttemptItem[], mode: Mode): ConfirmedOrder {
  const source = fields(value, ['id', 'accountId', 'createdAt', 'status', 'items', 'total']);
  const accountId = id(source.accountId);
  requireValid(accountId === owner && source.status === 'WAITING_PAYMENT');
  const rawItems = list(source.items);
  requireValid(rawItems.length === snapshot.length);
  const parts: bigint[] = [];
  const items = rawItems.map((value, index) => {
    const item = fields(value, ['productId', 'quantity', 'unitPrice', 'subtotal']);
    const productId = id(item.productId);
    const count = quantity(item.quantity, mode);
    requireValid(productId === snapshot[index]?.productId && count === snapshot[index]?.quantity);
    const unitPrice = orderMoney(item.unitPrice);
    const subtotal = orderMoney(item.subtotal);
    const computed = exact.multiplyCents(unitPrice.cents, count);
    requireValid(computed.ok && computed.value === subtotal.cents);
    parts.push(subtotal.cents);
    return Object.freeze({ productId, quantity: count, unitPrice: unitPrice.text, subtotal: subtotal.text });
  });
  const total = orderMoney(source.total);
  const computed = exact.sumCents(parts);
  requireValid(computed.ok && computed.value === total.cents);
  return Object.freeze({ id: id(source.id), accountId, createdAt: utc(source.createdAt),
    status: 'WAITING_PAYMENT', items: Object.freeze(items), total: total.text });
}
function attempt(value: unknown, mode: Mode): OrderAttempt {
  // Inspect state through a descriptor before deciding the exact allowed shape.
  requireValid(value !== null && typeof value === 'object');
  const state = Object.getOwnPropertyDescriptor(value, 'state')?.value as unknown;
  const source = fields(value, ['attemptId', 'ownerSub', 'cartId', 'cartRevision', 'authEpoch',
    'documentId', 'state', 'snapshot', 'warnings', ...(state === 'CONFIRMED' ? ['confirmation'] : [])]);
  requireValid(state === 'PREPARED' || state === 'IN_FLIGHT' || state === 'UNCERTAIN' || state === 'CONFIRMED' || state === 'REJECTED');
  const ownerSub = id(source.ownerSub);
  const rawSnapshot = fields(source.snapshot, ['ownerSub', 'items']);
  requireValid(id(rawSnapshot.ownerSub) === ownerSub);
  const items = list(rawSnapshot.items).map((value): AttemptItem => {
    const item = fields(value, ['productId', 'quantity', 'name', 'unitPrice']);
    return Object.freeze({ productId: id(item.productId), quantity: quantity(item.quantity, mode),
      name: text(item.name), unitPrice: orderMoney(item.unitPrice).text });
  });
  requireValid(items.length > 0);
  unique(items, (item) => item.productId);
  // Snapshot must have been calculable; confirmed prices may differ from it.
  const subtotals = items.map((item) => exact.multiplyCents(orderMoney(item.unitPrice).cents, item.quantity));
  requireValid(subtotals.every((part) => part.ok));
  requireValid(exact.sumCents(subtotals.map((part) => { requireValid(part.ok); return part.value; })).ok);
  const warnings = codes(source.warnings, ['OUTCOME_UNKNOWN']);
  requireValid(state === 'UNCERTAIN' ? warnings.length === 1 : warnings.length === 0);
  const base: AttemptRecord = { attemptId: text(source.attemptId), ownerSub, cartId: text(source.cartId),
    cartRevision: integer(source.cartRevision, mode), authEpoch: integer(source.authEpoch, mode),
    documentId: text(source.documentId), snapshot: Object.freeze({ ownerSub, items: Object.freeze(items) }), warnings };
  return state === 'CONFIRMED'
    ? Object.freeze({ ...base, state, confirmation: confirmation(source.confirmation, ownerSub, items, mode) })
    : Object.freeze({ ...base, state });
}
function envelope(value: unknown, mode: Mode): TabSessionEnvelope {
  const source = fields(value, ['schemaVersion', 'sessionId', 'revision', 'recovery', 'cart', 'attempts']);
  requireValid(integer(source.schemaVersion, mode) === SCHEMA_VERSION);
  requireValid(source.recovery === 'READY' || source.recovery === 'BLOCKED');
  const currentCart = cart(source.cart, mode);
  const attempts = list(source.attempts).map((value) => attempt(value, mode));
  unique(attempts, (record) => record.attemptId);
  unique(attempts.filter((record) => record.state === 'CONFIRMED'), (record) => record.confirmation.id);
  requireValid(attempts.filter((record) => record.state === 'PREPARED' || record.state === 'IN_FLIGHT').length <= 1);
  // The same cart/revision always denotes the same owner and composition, even
  // after that cart was discarded. Prices and labels may change independently.
  type Composition = { readonly ownerSub: AccountId | null; readonly items: readonly { readonly productId: CanonicalId; readonly quantity: Quantity }[] };
  const references = new Map<string, Map<number, Composition>>();
  references.set(currentCart.cartId, new Map([[currentCart.revision, { ownerSub: currentCart.ownerSub, items: currentCart.lines }]]));
  for (const record of attempts) {
    if (record.cartId === currentCart.cartId) requireValid(record.cartRevision <= currentCart.revision);
    let revisions = references.get(record.cartId);
    if (revisions === undefined) { revisions = new Map(); references.set(record.cartId, revisions); }
    const previous = revisions.get(record.cartRevision);
    if (previous !== undefined) {
      requireValid(record.ownerSub === previous.ownerSub && record.snapshot.items.length === previous.items.length);
      requireValid(record.snapshot.items.every((item, index) => item.productId === previous.items[index]?.productId &&
        item.quantity === previous.items[index]?.quantity));
    } else revisions.set(record.cartRevision, record.snapshot);
  }
  return Object.freeze({ schemaVersion: SCHEMA_VERSION, sessionId: text(source.sessionId),
    revision: integer(source.revision, mode), recovery: source.recovery,
    cart: currentCart, attempts: Object.freeze(attempts) });
}

export function decodeEnvelope(source: string): ExactResult<TabSessionEnvelope> {
  try {
    const parsed = exact.parseJson(source);
    return parsed.ok ? { ok: true, value: envelope(parsed.value, 'wire') } : { ok: false };
  } catch { return { ok: false }; }
}
export function encodeEnvelope(source: unknown): ExactResult<string> {
  try {
    const validated = envelope(source, 'domain');
    // Only cart observation cents differ on storage; no generic JSON replacer.
    const stored = { ...validated, cart: { ...validated.cart, lines: validated.cart.lines.map((line) => ({
      ...line, price: { ...line.price, cents: line.price.cents === null ? null : line.price.cents.toString() },
    })) } };
    return exact.stringifyJson(stored);
  } catch { return { ok: false }; }
}
