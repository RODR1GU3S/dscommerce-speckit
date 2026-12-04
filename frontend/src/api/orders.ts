/** Registration wire boundary only; no refusal classification or retry. */
import { exact } from '../domain/exact';
import { decodeConfirmation } from '../domain/confirmation';
import type { PreparedAttempt } from '../domain/attempt';
import type { ExactResult } from '../domain/types';
import type { ConfirmedOrder } from '../session/envelope';
import type { HttpClient, HttpResult } from './http';

export function encodeOrderItems(value: unknown): ExactResult<string> {
  try {
    if (!Array.isArray(value) || value.length === 0) return { ok: false };
    const seen = new Set<string>(), items: { productId: bigint; quantity: number }[] = [];
    for (let index = 0; index < value.length; index++) {
      const entry = Object.getOwnPropertyDescriptor(value, String(index));
      if (!entry || !('value' in entry)) return { ok: false };
      const line: unknown = entry.value;
      if (line === null || typeof line !== 'object' || Array.isArray(line)) return { ok: false };
      const idField = Object.getOwnPropertyDescriptor(line, 'productId');
      const countField = Object.getOwnPropertyDescriptor(line, 'quantity');
      if (!idField || !('value' in idField) || !countField || !('value' in countField)) return { ok: false };
      const id: unknown = idField.value, count: unknown = countField.value;
      if (typeof id !== 'string' || typeof count !== 'number' || !Number.isInteger(count)) return { ok: false };
      const productId = exact.parseId(id), quantity = exact.parseQuantity(String(count));
      if (!productId.ok || !quantity.ok || seen.has(productId.value)) return { ok: false };
      seen.add(productId.value);
      // BigInt serializes as an exact JSON integer through the shared codec.
      // Project only these two fields; never serialize local metadata/callbacks.
      items.push({ productId: BigInt(productId.value), quantity: quantity.value });
    }
    return exact.stringifyJson({ items });
  } catch { return { ok: false }; }
}

export async function sendPreparedOrder(attempt: PreparedAttempt, transport: {
  readonly http: HttpClient; readonly accessToken: string;
}): Promise<HttpResult> {
  const body = encodeOrderItems(attempt.snapshot.items);
  if (!body.ok) return { kind: 'failure', reason: 'configuration', status: null, path: null };
  return transport.http.request({ method: 'POST', path: '/orders', body: body.value, accessToken: transport.accessToken });
}

export function decodeCreatedOrder(result: HttpResult, snapshot: unknown): ExactResult<ConfirmedOrder> {
  if (result.kind !== 'json' || result.status !== 201 || (result.path !== '/orders' && result.path !== '/api/orders')) return { ok: false };
  return decodeConfirmation(result.value, snapshot);
}
