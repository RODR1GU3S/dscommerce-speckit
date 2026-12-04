/** T043 codec boundaries; T039/F5 remains independently collected in full. */
import { describe, expect, it } from 'vitest';
import { encodeOrderItems, decodeCreatedOrder } from '../../src/api/orders';
import { decodeConfirmation } from '../../src/domain/confirmation';
import { exact } from '../../src/domain/exact';

const ownerSub = '9007199254740992', productId = '9223372036854775807';
const snapshot = { ownerSub, items: [{ productId, quantity: 2, name: 'Consulta', unitPrice: '10.00' }] };
const body = '{"id":9223372036854775806,"accountId":' + ownerSub + ',"createdAt":"2026-11-13T00:00:00.123Z",' +
  '"status":"WAITING_PAYMENT","items":[{"productId":' + productId + ',"quantity":2,"unitPrice":"12.00","subtotal":"24.00"}],"total":"24.00"}';
function parsed(text = body): unknown { const r = exact.parseJson(text); if (!r.ok) throw Error('T043_FIXTURE'); return r.value; }

describe('T043 strict order request', () => {
  it('projects metadata away and serializes Long and int32 maxima as integer tokens', () => {
    const result = encodeOrderItems([{ productId, quantity: 2147483647, name: 'local', unitPrice: '10.00', extra: true }]);
    expect(result.ok && result.value === '{"items":[{"productId":9223372036854775807,"quantity":2147483647}]}').toBe(true);
  });
  it('keeps 101 distinct lines in input order without a business cap', () => {
    const items = Array.from({ length: 101 }, (_, i) => ({ productId: String(9007199254740992n + BigInt(i)), quantity: 1 }));
    const expected = '{"items":[' + items.map(i => '{"productId":' + i.productId + ',"quantity":1}').join(',') + ']}';
    const result = encodeOrderItems(items); expect(result.ok && result.value === expected).toBe(true);
  });
  const invalid: readonly unknown[] = [[], null, [null], new Array(1), [{ productId, quantity: 1 }, { productId, quantity: 2 }],
    ...['01', '0', '1.0', '1e0', '9223372036854775808', 9007199254740992].map(id => [{ productId: id, quantity: 1 }]),
    ...[0, -1, 1.5, 2147483648, NaN, Infinity, '2', null].map(quantity => [{ productId, quantity }])];
  it.each(invalid.map(value => [value] as const))
    ('rejects invalid composition %# without partial output', value => { expect(encodeOrderItems(value).ok).toBe(false); });
  it('refuses accessor input without invoking it', () => {
    let read = false;
    const line = { get productId() { read = true; return productId; }, quantity: 1 };
    expect(!encodeOrderItems([line]).ok && !read).toBe(true);
  });
});

describe('T043 201 confirmation', () => {
  it('uses returned prices, preserves exact IDs and returns detached frozen values', () => {
    const input = parsed(), result = decodeConfirmation(input, snapshot);
    expect(result.ok && result.value.id === '9223372036854775806' && result.value.accountId === ownerSub &&
      result.value.total === '24.00' && result.value.items[0]?.unitPrice === '12.00' &&
      Object.isFrozen(result.value) && Object.isFrozen(result.value.items) && Object.isFrozen(result.value.items[0])).toBe(true);
    if (result.ok) {
      Reflect.set(input as object, 'total', '99.00'); expect(result.value.total === '24.00').toBe(true);
    }
  });
  it.each([
    ['owner', '"accountId":' + ownerSub, '"accountId":9007199254740993'],
    ['quoted ID', '"id":9223372036854775806', '"id":"9223372036854775806"'],
    ['decimal ID', '"id":9223372036854775806', '"id":1.0'],
    ['state', 'WAITING_PAYMENT', 'PAID'], ['UTC', '00:00:00.123Z', '00:00:00+03:00'],
    ['calendar', '2026-11-13', '2026-02-29'], ['hour', '00:00:00.123Z', '24:00:00Z'],
    ['precision', '.123Z', '.1234Z'], ['quantity', '"quantity":2', '"quantity":1'],
    ['quantity token', '"quantity":2', '"quantity":2.0'],
    ['zero money', '"unitPrice":"12.00"', '"unitPrice":"0.00"'],
    ['financial type', '"unitPrice":"12.00"', '"unitPrice":12.00'],
    ['subtotal', '"subtotal":"24.00"', '"subtotal":"23.99"'],
    ['total', '"total":"24.00"', '"total":"24.01"'],
    ['financial precision', '"total":"24.00"', '"total":"24.000"'],
    ['extra field', '"items":[', '"unknown":true,"items":['],
    ['item field', '"quantity":2', '"extra":null,"quantity":2'],
  ])('rejects unusable response %s', (_label, from, to) => {
    expect(decodeConfirmation(parsed(body.replace(from, to)), snapshot).ok).toBe(false);
  });
  it('requires complete composition in snapshot order', () => {
    const text = body.replace('"items":[', '"items":[{"productId":1,"quantity":1,"unitPrice":"1.00","subtotal":"1.00"},').replace('"total":"24.00"', '"total":"25.00"');
    const extra = { productId: '1', quantity: 1 };
    expect(decodeConfirmation(parsed(text), { ownerSub, items: [...snapshot.items, extra] }).ok).toBe(false);
    expect(decodeConfirmation(parsed(text), snapshot).ok).toBe(false);
    expect(decodeConfirmation(parsed(), { ownerSub, items: [] }).ok).toBe(false);
  });
  it('retains maximum financial strings without using preview or floating point', () => {
    const amount = '99999999999999999.99';
    const text = body.replace('"quantity":2', '"quantity":1').replaceAll('12.00', amount).replaceAll('24.00', amount);
    const result = decodeConfirmation(parsed(text), { ownerSub, items: [{ productId, quantity: 1 }] });
    expect(result.ok && result.value.total === amount && result.value.items[0]?.subtotal === amount).toBe(true);
  });
  it.each(['root', 'api'])('accepts only a usable 201 on the actual order path %s', context => {
    const path = context === 'root' ? '/orders' : '/api/orders';
    expect(decodeCreatedOrder({ kind: 'json', status: 201, path, value: parsed() }, snapshot).ok).toBe(true);
    for (const status of [200, 202, 204, 400, 500]) {
      expect(decodeCreatedOrder({ kind: 'json', status, path, value: parsed() }, snapshot).ok).toBe(false);
    }
    expect(decodeCreatedOrder({ kind: 'json', status: 201, path: '/other/orders', value: parsed() }, snapshot).ok).toBe(false);
  });
});
