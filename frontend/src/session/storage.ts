/** One atomic sessionStorage value, no memory fallback, cleanup or UI effects. */
import { exact } from '../domain/exact';
import { decodeEnvelope, encodeEnvelope, SCHEMA_VERSION } from './envelope';
import type { TabSessionEnvelope } from './envelope';

export const SESSION_KEY = 'dscommerce.tab-session';
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export type StorageFailure = 'corrupt' | 'version' | 'access' | 'write' | 'invalid' | 'recovery';
export type SessionRead =
  | { readonly kind: 'empty' }
  | { readonly kind: 'ready'; readonly envelope: TabSessionEnvelope }
  | { readonly kind: 'blocked'; readonly reason: StorageFailure; readonly message: string };
export type SessionWrite =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: StorageFailure; readonly message: string };

const messages: Record<StorageFailure, string> = {
  corrupt: 'Não foi possível recuperar a sessão: os dados armazenados são inválidos.',
  version: 'Não foi possível recuperar a sessão: a versão armazenada é incompatível.',
  access: 'Não foi possível acessar o armazenamento da sessão. As operações permanecem bloqueadas.',
  write: 'Não foi possível preservar a sessão. A alteração não foi confirmada como persistida.',
  invalid: 'Não foi possível preservar a sessão: a alteração é inválida ou perderia dados anteriores.',
  recovery: 'A recuperação da sessão permanece bloqueada. Isso não cancela nem comprova ausência de pedido.',
};
function blocked(reason: StorageFailure): Extract<SessionRead, { kind: 'blocked' }> {
  return { kind: 'blocked', reason, message: messages[reason] };
}
function refused(reason: StorageFailure): SessionWrite {
  return { ok: false, reason, message: messages[reason] };
}
function inspect(raw: string | null): SessionRead {
  if (raw === null) return { kind: 'empty' };
  const result = decodeEnvelope(raw);
  if (result.ok) return result.value.recovery === 'READY'
    ? { kind: 'ready', envelope: result.value } : blocked('recovery');
  // Diagnose only the header; never salvage a partially validated envelope.
  const parsed = exact.parseJson(raw);
  if (parsed.ok && parsed.value !== null && typeof parsed.value === 'object' && !Array.isArray(parsed.value)) {
    const version = exact.numberLexeme((parsed.value as Record<string, unknown>).schemaVersion);
    if (!version.ok || version.value !== String(SCHEMA_VERSION)) return blocked('version');
  }
  return blocked('corrupt');
}
function same(left: unknown, right: unknown): boolean {
  const a = exact.stringifyJson(left);
  const b = exact.stringifyJson(right);
  return a.ok && b.ok && a.value === b.value;
}
/** Guard retention/identity at the write boundary, without resolving outcomes. */
function preserves(previous: TabSessionEnvelope, next: TabSessionEnvelope): boolean {
  if (previous.sessionId !== next.sessionId || next.revision < previous.revision) return false;
  if (next.revision === previous.revision && !same(previous, next)) return false;
  if (previous.cart.cartId === next.cart.cartId) {
    if (next.cart.revision < previous.cart.revision) return false;
    if (next.cart.revision === previous.cart.revision && !same(
      { owner: previous.cart.ownerSub, items: previous.cart.lines.map(({ productId, quantity }) => ({ productId, quantity })) },
      { owner: next.cart.ownerSub, items: next.cart.lines.map(({ productId, quantity }) => ({ productId, quantity })) },
    )) return false;
  }
  return previous.attempts.every((record) => {
    const retained = next.attempts.find((candidate) => candidate.attemptId === record.attemptId);
    const unresolved = record.state === 'PREPARED' || record.state === 'IN_FLIGHT' || record.state === 'UNCERTAIN';
    if (!retained) return !unresolved;
    const { state: _oldState, warnings: _oldWarnings, ...oldIdentity } = record;
    const { state: _newState, warnings: _newWarnings, ...newIdentity } = retained;
    if (record.state === 'CONFIRMED' || record.state === 'REJECTED') return same(record, retained);
    const { confirmation: _confirmation, ...identity } = newIdentity as typeof newIdentity & { confirmation?: unknown };
    if (!same(oldIdentity, identity)) return false;
    return !(record.state === 'UNCERTAIN' && (retained.state === 'PREPARED' || retained.state === 'IN_FLIGHT')) &&
      !(record.state === 'IN_FLIGHT' && retained.state === 'PREPARED');
  });
}

export function createSessionStorage({ getStorage = () => globalThis.sessionStorage }: {
  readonly getStorage?: () => StoragePort;
} = {}) {
  function write(candidate: unknown, expected?: TabSessionEnvelope | null): SessionWrite {
    const encoded = encodeEnvelope(candidate);
    if (!encoded.ok) return refused('invalid');
    const decoded = decodeEnvelope(encoded.value);
    if (!decoded.ok) return refused('invalid');
    const expectedValue = expected === undefined || expected === null ? null : encodeEnvelope(expected);
    if (expectedValue !== null && !expectedValue.ok) return refused('invalid');
    let port: StoragePort;
    let previous: SessionRead;
    try {
      port = getStorage();
      previous = inspect(port.getItem(SESSION_KEY));
    } catch { return refused('access'); }
    if (previous.kind === 'blocked') return refused(previous.reason);
    // T042: compare at the synchronous write boundary, not only before preflight.
    // null means legitimate absence; undefined preserves the existing write API.
    if (expected !== undefined) {
      if (expected === null) { if (previous.kind !== 'empty') return refused('invalid'); }
      else {
        if (previous.kind !== 'ready' || expectedValue === null || !expectedValue.ok) return refused('invalid');
        const actual = encodeEnvelope(previous.envelope);
        if (!actual.ok || actual.value !== expectedValue.value) return refused('invalid');
      }
    }
    if (previous.kind === 'ready' && !preserves(previous.envelope, decoded.value)) return refused('invalid');
    try {
      // Web Storage setItem is atomic on failure, including quota. No fallback/eviction.
      port.setItem(SESSION_KEY, encoded.value);
      return { ok: true };
    } catch { return refused('write'); }
  }
  return Object.freeze({
    read(): SessionRead {
      try { return inspect(getStorage().getItem(SESSION_KEY)); }
      catch { return blocked('access'); }
    },
    write(candidate: unknown): SessionWrite {
      return write(candidate);
    },
    writeIfCurrent(candidate: unknown, expected: TabSessionEnvelope | null): SessionWrite {
      return write(candidate, expected);
    },
  });
}
export type SessionStorage = ReturnType<typeof createSessionStorage>;
