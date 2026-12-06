/**
 * T018 authorship only: U / US2.1–8. US2.9 is I, per the approved matrix.
 * No discovery, provider, execution or RED/GREEN in this task.
 * Future T021 exports (no shim/mock here):
 *   createCart(cartId) -> { cartId, revision, ownerSub: null, lines }
 *   commandCart(cart, command) -> { ok, cart, error? }
 * Commands: add { product: CatalogProduct, quantity: string }, set-quantity
 * { productId, quantity: string }, increment/decrement/remove { productId }.
 * A line exposes validated CanonicalId/Quantity, name and the known ProductPrice.
 * Rejected commands expose a nonempty neutral error and preserve the whole cart.
 * Future T022 export: projectPreview(cart, observations?) -> { lines, total, eligible }.
 * Observations are { productId, kind: AVAILABLE, product: ProductDetail } or
 * { productId, kind: MISSING | INVALID_PRICE | READ_FAILED, product? }.
 * Projection lines expose productId/name/quantity/price/condition/subtotal (cents
 * or null). Without observations, use known prices for an explicitly local estimate.
 * With observations, an absent result is READ_FAILED, never silently omitted.
 * eligible means arithmetically usable lines, not authentication/order permission.
 * Missing future imports are preparation-blocked, never functional RED.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCart, commandCart } from '../../src/domain/cart';
import { projectPreview } from '../../src/domain/preview';
import { exact } from '../../src/domain/exact';
import type { CatalogProduct, ProductDetail, ProductPrice } from '../../src/api/products';
import type { AccountId, CanonicalId, Quantity } from '../../src/domain/types';

interface CartState {
  readonly cartId: string;
  readonly revision: number;
  readonly ownerSub: AccountId | null;
  readonly lines: readonly {
    readonly productId: CanonicalId; readonly name: string;
    readonly quantity: Quantity; readonly price: ProductPrice;
  }[];
}
interface CommandResult { readonly ok: boolean; readonly cart: CartState; readonly error?: string }

let networkCalls = 0;
beforeEach(() => {
  networkCalls = 0;
  vi.stubGlobal('fetch', () => { networkCalls++; throw new Error('F2_U_UNEXPECTED_NETWORK'); });
});
afterEach(() => {
  try { expect(networkCalls).toBe(0); } finally { vi.unstubAllGlobals(); }
});

// Literal inputs only. No duplicate command, quantity-parser or pricing algorithm.
function known(id: string, name: string, lexeme: string, cents: bigint | null, eligible = true): CatalogProduct {
  const parsed = exact.parseId(id);
  if (!parsed.ok) throw new Error('F2_U_FIXTURE_ID');
  return Object.freeze({ id: parsed.value, name, image: 'https://images.invalid/known.png',
    price: Object.freeze({ lexeme, cents, eligible }) });
}
const A = known('9007199254740993', 'Produto A', '10.00', 1000n);
const B = known('9007199254740992', 'Produto B', '7.50', 750n);
const MAX = known('9223372036854775807', 'Produto Long', '0.01', 1n);
const detail = (product: CatalogProduct): ProductDetail => Object.freeze({ ...product,
  description: 'Descrição conhecida.', categories: Object.freeze([]) });
function applied(result: CommandResult): CartState {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F2_U_EXPECTED_ACCEPTED_COMMAND');
  return result.cart;
}
function add(cart: CartState, product: CatalogProduct, quantity: string): CartState {
  return applied(commandCart(cart, { kind: 'add', product, quantity }));
}
function rejected(result: CommandResult, before: CartState): void {
  expect(result.ok).toBe(false);
  expect(typeof result.error === 'string' && result.error.length > 0).toBe(true);
  expect(result.cart).toEqual(before);
}
function frozen(cart: CartState): CartState {
  for (const line of cart.lines) { Object.freeze(line.price); Object.freeze(line); }
  Object.freeze(cart.lines);
  return Object.freeze(cart);
}
function pair(): CartState { return add(add(createCart('f2-unit'), A, '2'), B, '3'); }
function formatted(cents: bigint | null): string {
  if (cents === null) throw new Error('F2_U_EXPECTED_CALCULABLE_AMOUNT');
  return exact.formatCents(cents);
}

describe('F2-U anonymous cart commands and exact projections', () => {
  it('US2.1 E01 starts anonymous and empty with zero estimate and no eligible nonempty preview', () => {
    const cart: CartState = createCart('f2-empty');
    expect(cart).toMatchObject({ cartId: 'f2-empty', ownerSub: null, lines: [] });
    expect(Number.isInteger(cart.revision) && cart.revision >= 0).toBe(true);
    expect(projectPreview(cart)).toMatchObject({ lines: [], total: 0n, eligible: false });
  });

  it('US2.2 P01 projects all line fields and 10.00x2 plus 7.50x3 as exactly 42.50', () => {
    const cart = frozen(pair());
    const view = projectPreview(cart);
    expect(view.lines).toEqual([
      { productId: '9007199254740993', name: 'Produto A', quantity: 2,
        price: { lexeme: '10.00', cents: 1000n, eligible: true }, condition: 'AVAILABLE', subtotal: 2000n },
      { productId: '9007199254740992', name: 'Produto B', quantity: 3,
        price: { lexeme: '7.50', cents: 750n, eligible: true }, condition: 'AVAILABLE', subtotal: 2250n },
    ]);
    expect(view.total).toBe(4250n);
    expect(formatted(view.total)).toBe('42.50');
    expect(view.eligible).toBe(true);
    expect(cart.ownerSub).toBeNull();
  });

  it('US2.3 A01 merges the same exact ID as 2 plus 1 while preserving other lines', () => {
    const before = frozen(pair());
    const after = add(before, A, '1');
    expect(after.lines).toEqual([
      { productId: A.id, name: A.name, quantity: 3, price: A.price },
      { productId: B.id, name: B.name, quantity: 3, price: B.price },
    ]);
    expect(after.cartId).toBe(before.cartId);
    expect(after.ownerSub).toBeNull();
    expect(after.revision).toBeGreaterThan(before.revision);
    expect(projectPreview(after)).toMatchObject({ total: 5250n, eligible: true });
    expect(before.lines.map((line) => line.quantity)).toEqual([2, 3]);
  });

  it('US2.3 A02 does not merge adjacent Long IDs or distinct IDs with the same name', () => {
    const sameName = known(B.id, A.name, '7.50', 750n);
    const cart = add(add(add(createCart('f2-ids'), A, '2'), sameName, '3'), MAX, '1');
    expect(cart.lines.map((line) => [line.productId, line.quantity])).toEqual([
      ['9007199254740993', 2], ['9007199254740992', 3], ['9223372036854775807', 1],
    ]);
    expect(projectPreview(cart).total).toBe(4251n);
  });

  it('US2.4 Q01 replaces only the selected quantity and recalculates exact estimates', () => {
    const before = frozen(pair());
    const after = applied(commandCart(before, { kind: 'set-quantity', productId: A.id, quantity: '4' }));
    expect(after.lines[0]).toEqual({ productId: A.id, name: A.name, price: A.price, quantity: 4 });
    expect(after.lines[1]).toEqual(before.lines[1]);
    expect(projectPreview(after)).toMatchObject({ total: 6250n, eligible: true });
    expect(after.revision).toBeGreaterThan(before.revision);
    expect(before.lines.map((line) => line.quantity)).toEqual([2, 3]);
  });

  it('US2.4 Q02 increments and decrements one line without changing the other', () => {
    const before = frozen(pair());
    const up = applied(commandCart(before, { kind: 'increment', productId: B.id }));
    expect(up.lines[0]).toEqual(before.lines[0]);
    expect(up.lines[1]?.quantity).toBe(4);
    expect(projectPreview(up).total).toBe(5000n);
    const down = applied(commandCart(frozen(up), { kind: 'decrement', productId: B.id }));
    expect(down.lines).toEqual(before.lines);
    expect(projectPreview(down).total).toBe(4250n);
    expect(down.revision).toBeGreaterThan(up.revision);
    expect(before.lines[1]?.quantity).toBe(3);
  });

  it('US2.5 R01 rejects decrement below one without removing the line or changing revision', () => {
    const before = frozen(add(createCart('f2-min'), A, '1'));
    rejected(commandCart(before, { kind: 'decrement', productId: A.id }), before);
    expect(before.lines).toEqual([{ productId: A.id, name: A.name, price: A.price, quantity: 1 }]);
  });

  it('US2.5 R02 removes only the explicitly selected line', () => {
    const before = frozen(pair());
    const after = applied(commandCart(before, { kind: 'remove', productId: A.id }));
    expect(after.lines).toEqual([before.lines[1]]);
    expect(projectPreview(after)).toMatchObject({ total: 2250n, eligible: true });
    expect(after.revision).toBeGreaterThan(before.revision);
    expect(before.lines.length).toBe(2);
  });

  it('US2.5 R03 explicit removal of the last line yields an empty zero estimate', () => {
    const before = frozen(add(createCart('f2-last'), A, '1'));
    const after = applied(commandCart(before, { kind: 'remove', productId: A.id }));
    expect(after.lines).toEqual([]);
    expect(projectPreview(after)).toMatchObject({ lines: [], total: 0n, eligible: false });
    expect(before.lines[0]?.quantity).toBe(1);
  });

  const invalidQuantities = [
    ['V01', '0'], ['V02', '-1'], ['V03', '1.5'], ['V04', 'abc'],
    ['V05', '2147483648'], ['V06', '1x'], ['V07', '1.0'], ['V08', '1e2'],
    ['V09', ''], ['V10', ' 2'], ['V11', '2 '], ['V12', '+2'],
    ['V13', '02'], ['V14', '2\n'], ['V15', '2\u0000'], ['V16', '２'],
    ['V17', 'NaN'], ['V18', 'Infinity'], ['V19', '999999999999999999999999'],
  ] as const;
  describe.each(['add', 'set-quantity'] as const)('quantity input %s', (kind) => {
    it.each(invalidQuantities)('US2.6 %s rejects the complete invalid input and preserves every prior value', (_id, quantity) => {
      const before = frozen(pair());
      const command = kind === 'add' ? { kind, product: A, quantity } : { kind, productId: A.id, quantity };
      rejected(commandCart(before, Object.freeze(command)), before);
      expect(before.lines.map((line) => line.quantity)).toEqual([2, 3]);
      expect(projectPreview(before).total).toBe(4250n);
    });
  });

  it('US2.6 V20 rejects an invalid initial addition instead of manufacturing a line', () => {
    const before = frozen(createCart('f2-invalid-first'));
    rejected(commandCart(before, { kind: 'add', product: A, quantity: '1x' }), before);
    expect(before.lines).toEqual([]);
  });

  it('US2.7 C01 accepts maximum quantity without inventing a stock or lower commercial limit', () => {
    const cart = add(createCart('f2-max'), MAX, '2147483647');
    expect(cart.lines[0]?.quantity).toBe(2147483647);
    expect(projectPreview(cart)).toMatchObject({ total: 2147483647n, eligible: true });
  });

  it.each(['increment', 'add'] as const)('US2.7 C02 %s rejects maximum plus one atomically', (kind) => {
    const before = frozen(add(add(createCart('f2-overflow'), MAX, '2147483647'), B, '3'));
    const command = kind === 'add' ? { kind, product: MAX, quantity: '1' } : { kind, productId: MAX.id };
    rejected(commandCart(before, command), before);
    expect(before.lines.map((line) => line.quantity)).toEqual([2147483647, 3]);
  });

  it('US2.7 C03 rejects a multi-unit addition crossing capacity without applying its valid prefix', () => {
    const before = frozen(add(createCart('f2-cross'), MAX, '2147483646'));
    rejected(commandCart(before, { kind: 'add', product: MAX, quantity: '2' }), before);
    expect(before.lines[0]?.quantity).toBe(2147483646);
  });

  it('US2.6 US2.7 C04 accepts setting quantity to its exact maximum', () => {
    const before = frozen(add(createCart('f2-set-max'), MAX, '1'));
    const after = applied(commandCart(before, { kind: 'set-quantity', productId: MAX.id, quantity: '2147483647' }));
    expect(after.lines[0]?.quantity).toBe(2147483647);
    expect(projectPreview(after).total).toBe(2147483647n);
  });

  it('US2.3 C05 accepts 51 distinct lines without importing the catalogue page-size ceiling', () => {
    let cart: CartState = createCart('f2-lines');
    // Finite capacity probe, not a proof of unbounded resources. Fixture packing only.
    for (let index = 1; index <= 51; index++) cart = add(cart, known(String(index), 'Item ' + index, '0.01', 1n), '1');
    expect(cart.lines.length).toBe(51);
    expect(new Set(cart.lines.map((line) => line.productId)).size).toBe(51);
    expect(projectPreview(cart)).toMatchObject({ total: 51n, eligible: true });
  });

  it('US2.2 P02 preserves exact decimal arithmetic and exponent observations', () => {
    const a = known(A.id, A.name, '0.29', 29n);
    const b = known(B.id, B.name, '1.23e0', 123n);
    const cart = add(add(createCart('f2-decimal'), a, '3'), b, '2');
    const view = projectPreview(cart);
    expect(view.lines.map((line: { subtotal: bigint | null }) => line.subtotal)).toEqual([87n, 246n]);
    expect(view.total).toBe(333n);
    expect(formatted(view.total)).toBe('3.33');
  });

  it('US2.2 P03 preserves a representable monetary total above the native safe integer boundary', () => {
    const huge = known(A.id, A.name, '90071992547409.93', 9007199254740993n);
    const cart = add(createCart('f2-money-long'), huge, '1');
    expect(projectPreview(cart).total).toBe(9007199254740993n);
    expect(formatted(projectPreview(cart).total)).toBe('90071992547409.93');
  });

  it('US2.7 P04 preserves a valid maximum quantity when its subtotal cannot be represented', () => {
    const pricey = known(A.id, A.name, '99999999999999999.99', 9999999999999999999n);
    const cart = frozen(add(createCart('f2-subtotal-overflow'), pricey, '2147483647'));
    expect(projectPreview(cart)).toMatchObject({ lines: [{ productId: A.id, quantity: 2147483647, subtotal: null }],
      total: null, eligible: false });
    expect(cart.lines[0]?.quantity).toBe(2147483647);
    expect(cart.lines[0]?.price).toEqual(pricey.price);
  });

  it('US2.7 P05 retains both representable subtotals when their sum exceeds decimal19,2', () => {
    const max = known(A.id, A.name, '99999999999999999.99', 9999999999999999999n);
    const cart = frozen(add(add(createCart('f2-total-overflow'), max, '1'), MAX, '1'));
    const view = projectPreview(cart);
    expect(view.lines.map((line: { subtotal: bigint | null }) => line.subtotal)).toEqual([9999999999999999999n, 1n]);
    expect(view.total).toBeNull();
    expect(view.eligible).toBe(false);
    expect(cart.lines.map((line) => line.quantity)).toEqual([1, 1]);
  });

  it('US2.8 O01 keeps a missing product signalled without omitting it or fabricating a subtotal', () => {
    const cart = frozen(pair());
    const view = projectPreview(cart, [
      { productId: A.id, kind: 'MISSING' },
      { productId: B.id, kind: 'AVAILABLE', product: detail(B) },
    ]);
    expect(view.lines).toMatchObject([
      { productId: A.id, name: A.name, quantity: 2, condition: 'MISSING', subtotal: null },
      { productId: B.id, name: B.name, quantity: 3, condition: 'AVAILABLE', subtotal: 2250n },
    ]);
    expect(view.total).toBeNull();
    expect(view.eligible).toBe(false);
    expect(cart.lines.map((line) => line.quantity)).toEqual([2, 3]);
  });

  it.each([
    ['L01', '0', 0n], ['L02', '-1', -100n], ['L03', '0.001', null],
    ['L04', '1e17', 10000000000000000000n],
  ] as const)('US2.8 %s signals an observed invalid price without changing its lexeme or quantity', (_id, lexeme, cents) => {
    const cart = frozen(pair());
    const legacy = detail(known(A.id, '  Legado  ', lexeme, cents, false));
    const view = projectPreview(cart, [
      { productId: A.id, kind: 'INVALID_PRICE', product: legacy },
      { productId: B.id, kind: 'AVAILABLE', product: detail(B) },
    ]);
    expect(view.lines[0]).toMatchObject({ productId: A.id, name: '  Legado  ', quantity: 2,
      price: { lexeme, cents, eligible: false }, condition: 'INVALID_PRICE', subtotal: null });
    expect(view.lines[1]).toMatchObject({ productId: B.id, quantity: 3, subtotal: 2250n });
    expect(view.total).toBeNull();
    expect(view.eligible).toBe(false);
    expect(cart.lines[0]?.price).toEqual(A.price);
  });

  it('US2.8 O02 a missing observation is a read failure and cannot produce a partial total', () => {
    const cart = frozen(pair());
    const view = projectPreview(cart, [{ productId: B.id, kind: 'AVAILABLE', product: detail(B) }]);
    expect(view.lines).toMatchObject([
      { productId: A.id, quantity: 2, condition: 'READ_FAILED', subtotal: null },
      { productId: B.id, quantity: 3, condition: 'AVAILABLE', subtotal: 2250n },
    ]);
    expect(view.total).toBeNull();
    expect(view.eligible).toBe(false);
  });

  it('US2.8 O03 explicit removal of an unavailable line permits a complete remaining estimate', () => {
    const before = frozen(pair());
    const after = applied(commandCart(before, { kind: 'remove', productId: A.id }));
    expect(projectPreview(after, [{ productId: B.id, kind: 'AVAILABLE', product: detail(B) }]))
      .toMatchObject({ lines: [{ productId: B.id, quantity: 3, subtotal: 2250n }], total: 2250n, eligible: true });
    expect(before.lines.length).toBe(2);
  });
});
