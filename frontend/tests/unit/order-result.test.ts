/** T045: classify only the response bound to the expected registration path. */
import { describe, expect, it } from 'vitest';
import { classifyOrderResult } from '../../src/api/orderResult';
import type { HttpResult } from '../../src/api/http';
import { exact } from '../../src/domain/exact';

const snapshot = { ownerSub: '1', items: [{ productId: '2', quantity: 2, name: 'Consulta', unitPrice: '10.00' }] };
const order = '{"id":3,"accountId":1,"createdAt":"2026-11-13T00:00:00Z","status":"WAITING_PAYMENT",' +
  '"items":[{"productId":2,"quantity":2,"unitPrice":"12.00","subtotal":"24.00"}],"total":"24.00"}';
function parsed(text: string): unknown {
  const r = exact.parseJson(text); if (!r.ok) throw Error('T045_FIXTURE'); return r.value;
}
function refusal(path: string): unknown {
  return parsed(JSON.stringify({ status: 400, error: 'Bad Request', message: 'Invalid order data', path }));
}
for (const path of ['/orders', '/api/orders']) describe('T045 classifier / ' + path, () => {
  it('delegates a complete 201 to the immutable validator and keeps returned prices', () => {
    const result = classifyOrderResult({ kind: 'json', status: 201, path, value: parsed(order) }, snapshot, path);
    expect(result.kind === 'CONFIRMED' && result.order.total === '24.00' &&
      result.order.items[0]?.unitPrice === '12.00' && Object.isFrozen(result.order)).toBe(true);
  });
  it.each(['owner', 'arithmetic', 'order'] as const)('does not accept an incompatible 201 / %s', change => {
    const body = change === 'owner' ? order.replace('"accountId":1', '"accountId":4') :
      change === 'arithmetic' ? order.replace('"total":"24.00"', '"total":"24.01"') :
        order.replace('"productId":2', '"productId":5');
    expect(classifyOrderResult({ kind: 'json', status: 201, path, value: parsed(body) }, snapshot, path).kind === 'UNCERTAIN').toBe(true);
  });
  it.each([201, 400])('refuses a transport path from another context / %i', status => {
    const other = path === '/orders' ? '/api/orders' : '/orders';
    expect(classifyOrderResult({ kind: 'json', status, path: other, value: status === 201 ? parsed(order) : refusal(path) },
      snapshot, path).kind === 'UNCERTAIN').toBe(true);
  });
  it.each(['/wrong/orders', '/orders?x=1', 'https://example.invalid/orders', ''])('refuses an unsupported expected path / %s', expected => {
    expect(classifyOrderResult({ kind: 'json', status: 400, path, value: refusal(path) }, snapshot, expected).kind === 'UNCERTAIN').toBe(true);
  });
  it('does not expose or retain arbitrary response data', () => {
    const privateText = ['untrusted', 'diagnostic'].join('-');
    const value = parsed(JSON.stringify({ status: 400, error: 'Bad Request', message: privateText, path }));
    const result = classifyOrderResult({ kind: 'json', status: 400, path, value }, snapshot, path);
    expect(result.kind === 'UNCERTAIN' && !JSON.stringify(result).includes(privateText)).toBe(true);
  });
  it.each(['accessor', 'symbol', 'prototype', 'missing', 'status-string', 'category-mismatch'] as const)
    ('requires exact own data fields without reading accessors / %s', change => {
      let accessed = false;
      const body = refusal(path) as Record<string, unknown>;
      if (change === 'accessor') Object.defineProperty(body, 'message', { enumerable: true, get() { accessed = true; return 'Invalid order data'; } });
      else if (change === 'symbol') Reflect.set(body, Symbol(), true);
      else if (change === 'prototype') Object.setPrototypeOf(body, { other: true });
      else if (change === 'missing') delete body.path;
      else if (change === 'status-string') body.status = '400';
      else body.error = 'Forbidden';
      expect(classifyOrderResult({ kind: 'json', status: 400, path, value: body }, snapshot, path).kind === 'UNCERTAIN' && !accessed).toBe(true);
    });
  it.each(['transport', 'invalid-response', 'configuration'] as const)('never infers rejection from HTTP failure / %s', reason => {
    const result: HttpResult = { kind: 'failure', reason, status: 400, path };
    expect(classifyOrderResult(result, snapshot, path).kind === 'UNCERTAIN').toBe(true);
  });
});
