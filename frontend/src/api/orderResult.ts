/** Interpret only the contracted registration result; never retain raw errors. */
import { exact } from '../domain/exact';
import type { ConfirmedOrder } from '../session/envelope';
import type { HttpResult } from './http';
import { decodeCreatedOrder } from './orders';

const refusals = [
  { status: 400, error: 'Bad Request', message: 'Invalid order data',
    notice: 'Dados do pedido inválidos. Revise os itens antes de confirmar novamente.' },
  { status: 401, error: 'Unauthorized', message: 'Authentication required or invalid',
    notice: 'A autenticação não foi aceita. Entre na conta novamente; o carrinho foi preservado.' },
  { status: 403, error: 'Forbidden', message: 'Order registration not permitted',
    notice: 'O registro do pedido não foi autorizado. Verifique a permissão da conta; os itens foram preservados.' },
  { status: 404, error: 'Not Found', message: 'Product not found',
    notice: 'Produto não encontrado no registro. Revise o carrinho; nenhum item foi removido.' },
  { status: 422, error: 'Unprocessable Entity', message: 'Duplicate product in order',
    notice: 'O pedido foi recusado por produtos duplicados. Revise os itens antes de confirmar novamente.' },
  { status: 422, error: 'Unprocessable Entity', message: 'Product price is not valid for order',
    notice: 'O pedido foi recusado por preço inválido. Os itens e as quantidades foram preservados.' },
  { status: 422, error: 'Unprocessable Entity', message: 'Order value cannot be represented',
    notice: 'O valor do pedido não pode ser representado. Revise a composição; nenhum valor foi arredondado.' },
] as const;

export type OrderResult =
  | { readonly kind: 'CONFIRMED'; readonly order: ConfirmedOrder }
  | { readonly kind: 'REJECTED'; readonly status: (typeof refusals)[number]['status']; readonly notice: string }
  | { readonly kind: 'UNCERTAIN' };
const uncertain: OrderResult = Object.freeze({ kind: 'UNCERTAIN' });

function errorFields(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const fields = ['status', 'error', 'message', 'path'], own = Reflect.ownKeys(value);
  if (own.length !== fields.length || !own.every(k => typeof k === 'string' && fields.includes(k))) return null;
  for (const key of fields) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (!field || !('value' in field) || !field.enumerable) return null;
  }
  return value as Record<string, unknown>;
}

export function classifyOrderResult(result: HttpResult, snapshot: unknown, expectedExternalPath: string): OrderResult {
  try {
    if ((expectedExternalPath !== '/orders' && expectedExternalPath !== '/api/orders') ||
        result.kind !== 'json' || result.path !== expectedExternalPath) return uncertain;
    if (result.status === 201) {
      const decoded = decodeCreatedOrder(result, snapshot);
      return decoded.ok ? Object.freeze({ kind: 'CONFIRMED', order: decoded.value }) : uncertain;
    }
    const body = errorFields(result.value);
    if (body === null || body.path !== expectedExternalPath) return uncertain;
    const status = exact.numberLexeme(body.status);
    if (!status.ok || status.value !== String(result.status)) return uncertain;
    const rule = refusals.find(r => r.status === result.status && r.error === body.error && r.message === body.message);
    return rule === undefined ? uncertain : Object.freeze({ kind: 'REJECTED', status: rule.status, notice: rule.notice });
  } catch { return uncertain; }
}
