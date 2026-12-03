/** Pure validation of the lossless registration response against its sent snapshot. */
import { exact } from './exact';
import type { CanonicalId, ExactResult, Quantity } from './types';
import type { ConfirmedOrder } from '../session/envelope';

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('CONFIRMATION_INVALID');
}
function record(value: unknown): Record<string, unknown> {
  requireValid(value !== null && typeof value === 'object' && !Array.isArray(value));
  const prototype: unknown = Object.getPrototypeOf(value);
  requireValid(prototype === Object.prototype || prototype === null);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    requireValid(typeof key === 'string' && descriptor && 'value' in descriptor && descriptor.enumerable);
  }
  return value as Record<string, unknown>;
}
function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const source = record(value);
  requireValid(Object.keys(source).length === keys.length && keys.every(key => Object.hasOwn(source, key)));
  return source;
}
function list(value: unknown): readonly unknown[] {
  requireValid(Array.isArray(value) && value.length > 0);
  requireValid(Reflect.ownKeys(value).length === value.length + 1);
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    requireValid(descriptor && 'value' in descriptor && descriptor.enumerable);
  }
  return value;
}
function domainId(value: unknown): CanonicalId {
  requireValid(typeof value === 'string');
  const result = exact.parseId(value); requireValid(result.ok); return result.value;
}
function wireId(value: unknown): CanonicalId {
  const token = exact.numberLexeme(value); requireValid(token.ok);
  return domainId(token.value);
}
function domainQuantity(value: unknown): Quantity {
  requireValid(typeof value === 'number' && Number.isInteger(value));
  const result = exact.parseQuantity(String(value)); requireValid(result.ok); return result.value;
}
function wireQuantity(value: unknown): Quantity {
  const token = exact.numberLexeme(value); requireValid(token.ok);
  const result = exact.parseQuantity(token.value); requireValid(result.ok); return result.value;
}
function money(value: unknown): { readonly text: string; readonly cents: bigint } {
  requireValid(typeof value === 'string');
  const result = exact.parseOrderMoney(value); requireValid(result.ok);
  return { text: value, cents: result.value };
}
function utc(value: unknown): string {
  requireValid(typeof value === 'string');
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/.exec(value);
  requireValid(match?.[0] === value);
  const canonical = match[1] + '.' + (match[2] ?? '').padEnd(3, '0') + 'Z';
  const milliseconds = Date.parse(value);
  requireValid(Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === canonical);
  return value;
}

export function decodeConfirmation(value: unknown, snapshot: unknown): ExactResult<ConfirmedOrder> {
  try {
    const sent = record(snapshot), owner = domainId(sent.ownerSub), seen = new Set<string>();
    const expected = list(sent.items).map(value => {
      const item = record(value), productId = domainId(item.productId), quantity = domainQuantity(item.quantity);
      requireValid(!seen.has(productId)); seen.add(productId);
      return { productId, quantity };
    });
    const source = fields(value, ['id', 'accountId', 'createdAt', 'status', 'items', 'total']);
    const id = wireId(source.id), accountId = wireId(source.accountId);
    requireValid(accountId === owner && source.status === 'WAITING_PAYMENT');
    const rawItems = list(source.items); requireValid(rawItems.length === expected.length);
    const parts: bigint[] = [];
    const items = rawItems.map((value, index) => {
      const item = fields(value, ['productId', 'quantity', 'unitPrice', 'subtotal']);
      const productId = wireId(item.productId), quantity = wireQuantity(item.quantity);
      requireValid(productId === expected[index]?.productId && quantity === expected[index]?.quantity);
      const unitPrice = money(item.unitPrice), subtotal = money(item.subtotal);
      const computed = exact.multiplyCents(unitPrice.cents, quantity);
      requireValid(computed.ok && computed.value === subtotal.cents);
      parts.push(subtotal.cents);
      return Object.freeze({ productId, quantity, unitPrice: unitPrice.text, subtotal: subtotal.text });
    });
    const total = money(source.total), computed = exact.sumCents(parts);
    requireValid(computed.ok && computed.value === total.cents);
    // Preview prices and names never determine the accepted financial result.
    return { ok: true, value: Object.freeze({ id, accountId, createdAt: utc(source.createdAt),
      status: 'WAITING_PAYMENT', items: Object.freeze(items), total: total.text }) };
  } catch { return { ok: false }; }
}
