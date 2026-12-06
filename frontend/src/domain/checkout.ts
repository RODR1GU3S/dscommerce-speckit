/** Explicit preparation, dispatch and local observation of order results. */
import { prepareAttempt, resumeAttempt } from './attempt';
import type { PreparedAttempt } from './attempt';
import { commandCartAsOwner } from './cart';
import type { CartCommand } from './cart';
import { createPreview } from './preview';
import { canApplyResult } from './resultGuards';
import type { Authentication, AuthenticationSnapshot } from './authentication';
import type { HttpClient, HttpResult } from '../api/http';
import type { ProductsClient } from '../api/products';
import { sendPreparedOrder } from '../api/orders';
import { classifyOrderResult } from '../api/orderResult';
import { decodeEnvelope, encodeEnvelope } from '../session/envelope';
import type { ConfirmedOrder, OrderAttempt, SessionCart, TabSessionEnvelope } from '../session/envelope';
import type { HydratedSession } from '../session/hydrate';
import type { SessionStorage } from '../session/storage';

export interface CheckoutOptions {
  readonly session: HydratedSession;
  readonly storage: SessionStorage;
  readonly http: HttpClient;
  readonly products: ProductsClient;
  readonly authentication: Authentication;
  readonly newAttemptId: () => string;
  readonly onResultHandled?: (handle: ResultHandle, late: boolean, changed: boolean) => void;
  /** Optional transport port; the default uses the strict registration adapter. */
  readonly sendPrepared?: (attempt: PreparedAttempt, transport: {
    readonly http: HttpClient; readonly accessToken: string;
  }) => Promise<HttpResult>;
}
export type ResultHandle = Pick<OrderAttempt, 'attemptId' | 'documentId'>;
export interface CheckoutSnapshot {
  readonly envelope: TabSessionEnvelope;
  readonly blocked: boolean;
  readonly preparedWriteFailed: boolean;
  readonly notice: string | null;
  /** Only validated, durably preserved results in the current context. */
  readonly knownResult: { readonly kind: 'CONFIRMED'; readonly order: ConfirmedOrder }
    | { readonly kind: 'REJECTED'; readonly status: number } | null;
}
const notices = {
  storage: 'Não foi possível preservar a sessão. O envio permanece bloqueado.',
  context: 'O contexto mudou durante a preparação. Nenhum novo envio foi iniciado.',
  preflight: 'Não foi possível atualizar uma prévia válida de todos os itens. O carrinho foi preservado.',
  identity: 'Confirme um carrinho não vazio com a autenticação do titular correspondente.',
  active: 'A composição permanece bloqueada durante a preparação ou observação de um envio.',
  pending: 'O resultado do envio ainda não foi estabelecido. A composição foi preservada, sem reenvio.',
} as const;
const observationTimeoutMs = 30_000;

// Module-local per document, rather than per coordinator or Storage wrapper.
// No timer/React effect owns this lease; only an explicit confirm starts work.
const observations = new Map<string, object>();
function next(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value === Number.MAX_SAFE_INTEGER) throw new Error('CHECKOUT_REVISION');
  return value + 1;
}
function same(left: TabSessionEnvelope, right: TabSessionEnvelope): boolean {
  const a = encodeEnvelope(left), b = encodeEnvelope(right);
  return a.ok && b.ok && a.value === b.value;
}
function validated(value: unknown): TabSessionEnvelope {
  const encoded = encodeEnvelope(value);
  if (encoded.ok) { const decoded = decodeEnvelope(encoded.value); if (decoded.ok) return decoded.value; }
  throw new Error('CHECKOUT_SESSION_REQUIRED');
}

export function createCheckout({ session, storage, http, products, authentication, newAttemptId,
  sendPrepared = sendPreparedOrder, onResultHandled }: CheckoutOptions) {
  if (session.kind !== 'ready' || typeof session.documentId !== 'string' || session.documentId.length === 0) {
    throw new Error('CHECKOUT_SESSION_REQUIRED');
  }
  let current = validated(session.envelope);
  const documentId = session.documentId, preview = createPreview(products);
  let durable = current.revision > 0 || current.cart.lines.length > 0 || current.attempts.length > 0;
  let blocked = false, disposed = false, generation = 0;
  let preparedWriteFailed = false;
  let notice: string | null = null;
  let accepted: { readonly attemptId: string; readonly ownerSub: string; readonly authEpoch: number; readonly generation: number;
    readonly result: NonNullable<CheckoutSnapshot['knownResult']> } | null = null;
  const unresolved = () => current.attempts.some(a => a.state === 'PREPARED' || a.state === 'IN_FLIGHT');
  function sync(): void {
    const read = storage.read();
    if (read.kind === 'blocked' || (read.kind === 'empty' && durable)) {
      blocked = true; notice = notices.storage;
    } else if (read.kind === 'ready') {
      durable = true;
      if (read.envelope.sessionId !== current.sessionId || read.envelope.revision < current.revision ||
          (read.envelope.revision === current.revision && !same(current, read.envelope))) {
        blocked = true; notice = notices.storage;
      } else current = read.envelope;
    }
  }
  function persist(candidate: TabSessionEnvelope): boolean {
    const envelope = validated(candidate);
    const saved = storage.writeIfCurrent(envelope, durable ? current : null);
    if (!saved.ok) { blocked = true; notice = notices.storage; return false; }
    current = envelope; durable = true;
    return true;
  }
  function matchingAuthentication(expected: TabSessionEnvelope, auth: AuthenticationSnapshot, ticket: number,
    allowLocalExpiry = false): AuthenticationSnapshot | null {
    if (disposed || ticket !== generation) return null;
    sync();
    const latest = authentication.snapshot();
    if (blocked || disposed || ticket !== generation || !same(current, expected) || latest.ownerSub !== auth.ownerSub) return null;
    if (latest.state === 'AUTHENTICATED' && latest.authEpoch === auth.authEpoch && latest.bearer === auth.bearer) return latest;
    // Local expiry clears the credential and advances the epoch once without replacing the account.
    return allowLocalExpiry && latest.state === 'EXPIRED' && latest.bearer === null &&
      latest.authEpoch === auth.authEpoch + 1 && latest.expiresAt === auth.expiresAt ? latest : null;
  }
  function snapshot(): CheckoutSnapshot {
    sync();
    const auth = authentication.snapshot(), result = accepted;
    const visible = !blocked && !disposed && result !== null && result.generation === generation &&
      (auth.state === 'AUTHENTICATED' || (result.result.kind === 'REJECTED' && result.result.status === 401 && auth.state === 'REJECTED')) &&
      auth.ownerSub === result.ownerSub && auth.authEpoch === result.authEpoch &&
      current.attempts.some(a => a.attemptId === result.attemptId && a.ownerSub === result.ownerSub &&
        (result.result.kind === 'CONFIRMED' ? a.state === 'CONFIRMED' && a.confirmation.id === result.result.order.id : a.state === 'REJECTED'));
    return Object.freeze({ envelope: current, blocked: blocked || disposed || observations.has(documentId) || unresolved(),
      preparedWriteFailed, notice, knownResult: visible && result !== null ? result.result : null });
  }
  sync();
  return Object.freeze({
    snapshot,
    command(command: CartCommand): void {
      try {
        if (disposed || observations.has(documentId)) { notice = notices.active; return; }
        sync(); if (blocked || unresolved()) { notice ??= notices.active; return; }
        const result = commandCartAsOwner(current.cart, command, authentication.snapshot());
        if (!result.ok) { notice = result.error; return; }
        if (result.cart === current.cart) return;
        const warnings = [...current.cart.warnings.filter(w => w !== 'PREVIEW_STALE'), 'PREVIEW_STALE' as const];
        const cart: SessionCart = { ...result.cart, warnings };
        if (persist({ ...current, revision: next(current.revision), cart })) { preview.invalidate(); notice = null; }
      } catch { blocked = true; notice = notices.storage; }
    },
    async confirm(options?: { readonly acknowledgeDuplicateRisk?: boolean }): Promise<void> {
      if (disposed || observations.has(documentId)) return;
      const lease = {}, ticket = ++generation;
      observations.set(documentId, lease); // Before any port, await or reentrant call.
      try {
        sync(); if (blocked) return;
        if (unresolved()) { notice = notices.active; return; }
        notice = null;
        accepted = null;
        const selected = current, auth = authentication.snapshot();
        if (auth.state !== 'AUTHENTICATED' || auth.bearer === null || auth.bearer.length === 0 ||
            auth.ownerSub === null || selected.cart.ownerSub !== auth.ownerSub || selected.cart.lines.length === 0) {
          notice = notices.identity; return;
        }
        if (options?.acknowledgeDuplicateRisk !== true &&
            selected.attempts.some(a => a.state === 'UNCERTAIN')) {
          notice = 'O envio anterior pode ter criado um pedido. Um novo envio pode criar outro pedido.';
          return;
        }
        await preview.refresh(selected.cart);
        if (!matchingAuthentication(selected, auth, ticket)) { notice ??= notices.context; return; }
        const fresh = preview.snapshot(selected.cart);
        if (!fresh.ready) { notice = notices.preflight; return; }
        const cart: SessionCart = Object.freeze({ ...selected.cart, warnings: Object.freeze([]),
          lines: Object.freeze(fresh.lines.map(({ productId, quantity, name, price }) => Object.freeze({ productId, quantity, name, price }))) });
        const attempt = prepareAttempt({ cart, authentication: auth, attemptId: newAttemptId(),
          documentId, now: authentication.now() });
        if (!attempt.ok) { notice = notices.preflight; return; }
        if (!matchingAuthentication(selected, auth, ticket)) { notice ??= notices.context; return; }
        if (!persist({ ...selected, revision: next(selected.revision), cart,
          attempts: [...selected.attempts, attempt.value] })) {
          preparedWriteFailed = true;
          return;
        }
        if (!matchingAuthentication(current, auth, ticket)) { notice ??= notices.context; return; }
        // PREPARED is already durable. No transport occurs if this second write fails.
        if (!persist({ ...current, revision: next(current.revision), attempts: current.attempts.map(a =>
          a.attemptId === attempt.value.attemptId ? { ...a, state: 'IN_FLIGHT' as const } : a) })) return;
        if (!matchingAuthentication(current, auth, ticket)) { notice ??= notices.context; return; }
        const recordAtSend = current.attempts.at(-1);
        if (recordAtSend?.state !== 'IN_FLIGHT' || recordAtSend.attemptId !== attempt.value.attemptId) return;
        const original = recordAtSend;
        const sending = current;
        const handle = Object.freeze({ attemptId: original.attemptId, documentId: original.documentId });
        function preserveUncertainty(): boolean {
          if (blocked || disposed || ticket !== generation) return false;
          const retained = current.attempts.find(a => a.attemptId === original.attemptId);
          if (retained?.state !== 'IN_FLIGHT' || !canApplyResult(retained, original)) return false;
          return persist({ ...current, revision: next(current.revision), attempts: current.attempts.map(a =>
            a === retained ? resumeAttempt(original, documentId) : a) });
        }
        function consume(result: HttpResult | null, expected: TabSessionEnvelope | null, late: boolean): void {
          let changed = false;
          try {
            const outcome = result === null ? null : classifyOrderResult(result, original.snapshot, result.path ?? '');
            const isAuthenticationRefusal = outcome?.kind === 'REJECTED' && outcome.status === 401;
            const matched = expected === null ? null : matchingAuthentication(expected, auth, ticket, isAuthenticationRefusal);
            if (matched === null) {
              if (!late) preserveUncertainty();
              return;
            }
            const record = current.attempts.at(-1);
            if (record === undefined || auth.ownerSub === null || !canApplyResult(record, {
              attemptId: handle.attemptId, documentId, ownerSub: auth.ownerSub, cartId: current.cart.cartId,
              cartRevision: current.cart.revision, authEpoch: auth.authEpoch,
            }) || current.cart.ownerSub !== record.ownerSub) return;
            if (outcome === null || outcome.kind === 'UNCERTAIN') {
              if (!late && preserveUncertainty()) notice = notices.pending;
              return;
            }
            // A refused write must still publish the storage impediment in the same context.
            changed = true;
            if (outcome.kind === 'REJECTED') {
              if (!persist({ ...current, revision: next(current.revision),
                cart: { ...current.cart, warnings: selected.cart.warnings }, attempts: current.attempts.map(a =>
                  a === record ? { ...a, state: 'REJECTED' as const, warnings: [] } : a) })) return;
              authentication.observeStatus(outcome.status, matched.authEpoch);
              accepted = Object.freeze({ attemptId: record.attemptId, ownerSub: record.ownerSub,
                authEpoch: authentication.snapshot().authEpoch, generation: ticket,
                result: Object.freeze({ kind: 'REJECTED', status: outcome.status }) });
              notice = outcome.notice;
              return;
            }
            if (!persist({ ...current, revision: next(current.revision), cart: { ...current.cart,
              revision: next(current.cart.revision), lines: [], warnings: [] }, attempts: current.attempts.map(a =>
                a === record ? { ...a, state: 'CONFIRMED' as const, warnings: [], confirmation: outcome.order } : a) })) return;
            accepted = Object.freeze({ attemptId: record.attemptId, ownerSub: record.ownerSub, authEpoch: auth.authEpoch, generation: ticket,
              result: Object.freeze({ kind: 'CONFIRMED', order: outcome.order }) });
            preview.invalidate(); notice = null;
          } catch {
            if (!late || changed) { blocked = true; notice = notices.storage; }
          } finally {
            onResultHandled?.(handle, late, changed);
          }
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const deadline = Symbol();
        const elapsed = new Promise<typeof deadline>(resolve => {
          timer = setTimeout(() => resolve(deadline), observationTimeoutMs);
        });
        const transport = Object.freeze({ http, accessToken: auth.bearer });
        const response = Promise.resolve().then(() => sendPrepared(attempt.value, transport)).catch(() => null);
        const result = await Promise.race([response, elapsed]).finally(() => clearTimeout(timer));
        if (result !== deadline) { consume(result, sending, false); return; }
        let expected: TabSessionEnvelope | null = null;
        try {
          const matched = matchingAuthentication(sending, auth, ticket, true);
          if (preserveUncertainty() && matched !== null) {
            expected = current;
            if (matched.state === 'AUTHENTICATED') notice = notices.pending;
          }
        } finally {
          // The deadline releases local observation, but the original transport still has one consumer.
          void response.then(value => consume(value, expected, true));
        }
      } catch {
        notice = notices.pending;
      } finally {
        if (observations.get(documentId) === lease) observations.delete(documentId);
      }
    },
    /** Stops unsent preparation; does not abort or cancel a remotely sent order. */
    dispose(): void { disposed = true; generation++; preview.invalidate(); },
  });
}
