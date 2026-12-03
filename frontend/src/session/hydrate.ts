/** Document recovery with durable preservation of unresolved attempts. */
import { resumeAttempt } from '../domain/attempt';
import { createCart } from '../domain/cart';
import { decodeEnvelope, encodeEnvelope, SCHEMA_VERSION } from './envelope';
import type { TabSessionEnvelope } from './envelope';
import { SESSION_KEY } from './storage';
import type { SessionStorage, StoragePort } from './storage';

export type HydratedSession =
  | { readonly kind: 'ready'; readonly envelope: TabSessionEnvelope; readonly documentId: string;
      readonly authentication: { readonly state: 'ANONYMOUS'; readonly bearer: null; readonly password: null };
      readonly previewState: 'UNCHECKED'; readonly canSubmit: false }
  | { readonly kind: 'blocked'; readonly message: string };

function fresh(sessionId: string): TabSessionEnvelope {
  return Object.freeze({ schemaVersion: SCHEMA_VERSION, sessionId, revision: 0, recovery: 'READY',
    cart: Object.freeze({ ...createCart(sessionId + '.cart'), warnings: Object.freeze([]) }),
    attempts: Object.freeze([]) });
}

function ready(envelope: TabSessionEnvelope, documentId: string): HydratedSession {
  return Object.freeze({ kind: 'ready', envelope, documentId,
    authentication: Object.freeze({ state: 'ANONYMOUS', bearer: null, password: null }),
    previewState: 'UNCHECKED', canSubmit: false });
}

export function hydrateSession({ storage, sessionId, documentId }: {
  readonly storage: SessionStorage; readonly sessionId: string; readonly documentId: string;
}): HydratedSession {
  const stored = storage.read();
  if (stored.kind === 'blocked') return stored;
  if (stored.kind === 'ready') {
    const previous = stored.envelope;
    const attempts = previous.attempts.map(attempt =>
      attempt.state === 'PREPARED' || attempt.state === 'IN_FLIGHT'
        ? resumeAttempt(attempt, documentId) : attempt);
    if (attempts.every((attempt, index) => attempt === previous.attempts[index])) return ready(previous, documentId);
    const recovered = Object.freeze({ ...previous, revision: previous.revision + 1, attempts: Object.freeze(attempts) });
    const saved = storage.writeIfCurrent(recovered, previous);
    return saved.ok ? ready(recovered, documentId) : { kind: 'blocked', message: saved.message };
  }
  // Legitimate absence is a new empty cart, not a failed-read memory fallback.
  // Materialize it with the first explicit change, before publishing any items.
  // Public catalogue reads must not create storage state as a mount effect.
  return ready(fresh(sessionId), documentId);
}

/** Called only after explicit local-abandonment acceptance, never by hydration.
 * Replace atomically; no remove/clear interval, even for an incompatible envelope.
 * Valid attempt records survive cart abandonment without outcome transitions.
 */
export function abandonLocalSession({ sessionId, documentId, getStorage = () => globalThis.sessionStorage }: {
  readonly sessionId: string; readonly documentId: string; readonly getStorage?: () => StoragePort;
}): HydratedSession {
  try {
    const port = getStorage();
    const raw = port.getItem(SESSION_KEY); // A failed read never authorizes overwriting data.
    const previous = raw === null ? null : decodeEnvelope(raw);
    const empty = fresh(sessionId);
    const envelope: TabSessionEnvelope = previous?.ok ? {
      ...empty, sessionId: previous.value.sessionId, revision: previous.value.revision + 1,
      attempts: previous.value.attempts,
    } : empty;
    const encoded = encodeEnvelope(envelope);
    if (!encoded.ok) return { kind: 'blocked', message: 'Não foi possível abandonar o estado local com segurança. Os dados anteriores foram mantidos.' };
    port.setItem(SESSION_KEY, encoded.value);
    const validated = decodeEnvelope(encoded.value);
    return validated.ok ? ready(validated.value, documentId)
      : { kind: 'blocked', message: 'A recuperação da sessão permanece bloqueada.' };
  } catch {
    return { kind: 'blocked', message: 'Não foi possível abandonar o estado local. O armazenamento permanece indisponível e as operações estão bloqueadas.' };
  }
}
