import { describe, expect, it } from 'vitest';
import { isDeepStrictEqual } from 'node:util';
import { prepareAttempt } from '../../src/domain/attempt';

const NOW = Date.parse('2026-11-12T12:00:00Z');
function input() {
  return { attemptId: 'attempt-t042', documentId: 'document-t042', now: NOW,
    authentication: { state: 'AUTHENTICATED', ownerSub: '9007199254740992', bearer: 't042-memory-only',
      authEpoch: 4, expiresAt: NOW + 60000 },
    cart: { cartId: 'cart-t042', revision: 7, ownerSub: '9007199254740992', warnings: [] as string[], lines: [
      { productId: '9223372036854775806', name: 'Consulta', quantity: 2,
        price: { lexeme: '10.00', cents: 1000n, eligible: true } },
    ] } };
}
describe('T042 pure attempt preparation', () => {
  it('detaches and deeply freezes the exact identity and price observation without retaining credentials', () => {
    const source = input(), before = structuredClone(source), result = prepareAttempt(source);
    expect(result.ok).toBe(true); if (!result.ok) return;
    const a = result.value;
    expect(a.state === 'PREPARED' && a.ownerSub === source.cart.ownerSub && a.cartId === source.cart.cartId &&
      a.cartRevision === 7 && a.authEpoch === 4 && a.documentId === source.documentId).toBe(true);
    expect(isDeepStrictEqual(source, before)).toBe(true);
    expect(Object.isFrozen(a) && Object.isFrozen(a.snapshot) && Object.isFrozen(a.snapshot.items) &&
      Object.isFrozen(a.snapshot.items[0]) && Object.isFrozen(a.warnings)).toBe(true);
    const encoded = JSON.stringify(a);
    expect(!encoded.includes(source.authentication.bearer) && !/"(?:bearer|password|headers)"\s*:/i.test(encoded)).toBe(true);
    source.cart.lines[0]!.quantity = 9; source.cart.lines[0]!.price.cents = 99900n;
    expect(a.snapshot.items[0]?.quantity === 2 && a.snapshot.items[0]?.unitPrice === '10.00').toBe(true);
  });
  const invalid: readonly [string, (v: ReturnType<typeof input>) => void][] = [
    ['empty', v => { v.cart.lines = []; }], ['owner', v => { v.authentication.ownerSub = '2'; }],
    ['anonymous', v => { v.authentication.state = 'ANONYMOUS'; }], ['expired', v => { v.authentication.expiresAt = NOW; }],
    ['empty-access', v => { v.authentication.bearer = ''; }], ['header-access', v => { v.authentication.bearer = 'invalid\n'; }],
    ['epoch', v => { v.authentication.authEpoch = -1; }], ['revision', v => { v.cart.revision = -1; }],
    ['attempt-id', v => { v.attemptId = ''; }], ['document-id', v => { v.documentId = ''; }],
    ['quantity', v => { v.cart.lines[0]!.quantity = 0; }], ['duplicate', v => { v.cart.lines.push(structuredClone(v.cart.lines[0]!)); }],
    ['ineligible', v => { v.cart.lines[0]!.price.eligible = false; }],
    ['inconsistent-price', v => { v.cart.lines[0]!.price.cents = 1n; }],
    ['subtotal-capacity', v => { v.cart.lines[0]!.price = { lexeme: '99999999999999999.99', cents: 9999999999999999999n, eligible: true }; }],
  ];
  it.each(invalid)('refuses invalid preparation %s without mutating the source', (_name, change) => {
    const v = input(); change(v); const before = structuredClone(v);
    expect(prepareAttempt(v).ok).toBe(false); expect(isDeepStrictEqual(v, before)).toBe(true);
  });
});
