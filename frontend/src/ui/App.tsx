import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { HttpClient, HttpCreation } from '../api/http';
import { createProducts } from '../api/products';
import { sendPreparedOrder } from '../api/orders';
import type { CatalogProduct } from '../api/products';
import { commandCartAsOwner, createCart } from '../domain/cart';
import { createLogin } from '../api/login';
import { createAuthentication } from '../domain/authentication';
import { createIdentity } from '../domain/identity';
import { createCheckout } from '../domain/checkout';
import type { ResultHandle } from '../domain/checkout';
import type { Identity, IdentitySnapshot } from '../domain/identity';
import type { PasswordEntry } from '../domain/passwordEntry';
import type { CartCommand, CartCommandResult, CartState } from '../domain/cart';
import { createPreview, projectPreview } from '../domain/preview';
import type { PreviewSnapshot } from '../domain/preview';
import { abandonLocalSession, hydrateSession } from '../session/hydrate';
import type { HydratedSession } from '../session/hydrate';
import type { SessionCart } from '../session/envelope';
import { createSessionStorage } from '../session/storage';
import { Checkout } from './Checkout';
import { Confirmation } from './Confirmation';
import type { ConfirmedAttempt } from './Confirmation';
import { Login } from './Login';
import { AccountNotice, DecisionDialog } from './AccountNotice';
import { Catalog } from './Catalog';
import { ProductDetails } from './ProductDetails';
import { canonicalizeNavigation, currentNavigation, routeHref, subscribeNavigation } from './navigation';
import type { Route } from './navigation';
import { Status } from './Status';
import { UncertainResult } from './UncertainResult';

// One generation per loaded document, independent of sessionStorage and remounts.
const DOCUMENT_ID = crypto.randomUUID();

function reportHandledResult(handle: ResultHandle): void {
  const observer = (window as Window & {
    __f6B12ResultHandled?: (detail: ResultHandle & { version: 1; phase: 'APPLICATION_RESULT_HANDLED' }) => unknown;
  }).__f6B12ResultHandled;
  if (typeof observer !== 'function') return;
  try {
    void Promise.resolve(observer({ version: 1, attemptId: handle.attemptId, documentId: handle.documentId,
      phase: 'APPLICATION_RESULT_HANDLED' })).catch(() => {});
  } catch { /* The observer cannot affect checkout. */ }
}

/** Optional presentation restriction; it cannot override a real recovery failure. */
export type RecoveryState = 'unavailable' | 'checking' | 'blocked' | 'ready';

export interface AppProps {
  readonly api: HttpCreation;
  readonly recovery?: RecoveryState;
}

function titleFor(route: Route): string {
  switch (route.kind) {
    case 'catalog': return 'Catálogo';
    case 'product': return 'Detalhes do produto';
    case 'cart': return 'Carrinho';
    case 'login': return 'Entrar na conta';
    case 'confirmation': return 'Confirmação do pedido';
  }
}

function RecoveryNotice({ state, message }: { readonly state: Exclude<RecoveryState, 'ready'>; readonly message?: string }) {
  if (state === 'checking') {
    return <Status kind="loading" title="Recuperando a sessão"><p>Aguarde enquanto os dados desta sessão são verificados.</p></Status>;
  }
  if (state === 'blocked') {
    return (
      <Status kind="blocked" title="Não foi possível recuperar a sessão">
        <p>Os itens e resultados de compras não podem ser apresentados com segurança agora.</p>
        {message && <p>{message}</p>}
        <p>Isso não cancela nem comprova a ausência de um pedido enviado anteriormente.</p>
      </Status>
    );
  }
  return (
    <Status kind="info" title="Sessão indisponível">
      <p>A recuperação dos dados desta sessão ainda não está disponível.</p>
      <p>Os itens e resultados de compras não podem ser apresentados agora.</p>
    </Status>
  );
}

interface RouteContentProps {
  readonly route: Route;
  readonly http: HttpClient;
  readonly cart: CartState;
  readonly preview: PreviewSnapshot | null;
  readonly onAdd: (product: CatalogProduct) => void;
  readonly onCommand: (command: CartCommand) => CartCommandResult;
  readonly onRefresh: () => void;
  readonly onConfirm: (decisionKey: string | null) => void;
  readonly riskKey: string | null;
  readonly needsLogin: boolean;
  readonly checkoutBusy: boolean;
  readonly confirmDisabled: boolean;
  readonly checkoutBlocked: boolean;
  readonly checkoutNotice: string | null;
  readonly confirmation: ConfirmedAttempt | null;
  readonly confirmedOwner: string | null;
  readonly login: ReactNode;
}

/** Routes project accepted state; a fragment never starts a submission. */
function RouteContent({ route, http, cart, preview, onAdd, onCommand, onRefresh, onConfirm, riskKey, needsLogin,
  checkoutBusy, checkoutBlocked, checkoutNotice, confirmDisabled, confirmation, confirmedOwner, login }: RouteContentProps) {
  switch (route.kind) {
    case 'catalog':
      return <Catalog http={http} route={route} onAdd={onAdd} additionsDisabled={checkoutBlocked} />;
    case 'product':
      return <ProductDetails http={http} route={route} onAdd={onAdd} additionsDisabled={checkoutBlocked} />;
    case 'cart':
      return preview === null ? <Status kind="blocked" title="Carrinho indisponível"><p>Não foi possível iniciar a prévia.</p></Status>
        : <Checkout cart={cart} preview={preview} onCommand={onCommand} onRefresh={onRefresh} onConfirm={onConfirm}
          needsLogin={needsLogin} busy={checkoutBusy} blocked={checkoutBlocked} notice={checkoutNotice}
          confirmDisabled={confirmDisabled} riskKey={riskKey} />;
    case 'login':
      return login;
    case 'confirmation':
      return <Confirmation attempt={confirmation} ownerSub={confirmedOwner} />;
  }
}

function uncertainFor(state: IdentitySnapshot | null) {
  const auth = state?.authentication;
  return state !== null && auth?.state === 'AUTHENTICATED' && auth.bearer !== null
    ? state.envelope.attempts.filter(record => record.state === 'UNCERTAIN' && record.ownerSub === auth.ownerSub)
    : [];
}

function duplicateRiskKey(state: IdentitySnapshot | null): string | null {
  if (state === null || state.authentication.state !== 'AUTHENTICATED') return null;
  // Consent is local to the tab. Its warning discloses no foreign attempt data.
  const attempts = state.envelope.attempts.filter(record => record.state === 'UNCERTAIN');
  if (attempts.length === 0) return null;
  const { authEpoch, ownerSub } = state.authentication;
  const { cartId, revision } = state.envelope.cart;
  return JSON.stringify([authEpoch, ownerSub, cartId, revision, attempts.map(record => record.attemptId)]);
}

export function App({ api, recovery }: AppProps) {
  const [navigation, setNavigation] = useState(currentNavigation);
  const [storage] = useState(createSessionStorage);
  const [initialSession] = useState(() => hydrateSession({ storage, sessionId: crypto.randomUUID(), documentId: DOCUMENT_ID }));
  const authentication = useMemo(() => api.ok ? createAuthentication({ login: createLogin(api.client), now: () => Date.now() }) : null, [api]);
  function coordinator(session: HydratedSession): Identity | null {
    return session.kind === 'ready' && authentication !== null
      ? createIdentity({ session, storage, authentication, newCartId: () => crypto.randomUUID() }) : null;
  }
  const [initialIdentity] = useState(() => coordinator(initialSession));
  const identityRef = useRef(initialIdentity);
  const [identityState, setIdentityState] = useState<IdentitySnapshot | null>(() => initialIdentity?.snapshot() ?? null);
  const loginGeneration = useRef(0);
  const noticeTrigger = useRef<HTMLElement | null>(null);
  const returnFocus = useRef(false);
  const enterLink = useRef<HTMLAnchorElement>(null);
  const envelopeRef = useRef(initialSession.kind === 'ready' ? initialSession.envelope : null);
  const [failure, setFailure] = useState<string | null>(initialSession.kind === 'blocked' ? initialSession.message : null);
  const blockedRef = useRef(failure !== null);
  const checkoutRef = useRef<ReturnType<typeof createCheckout> | null>(null);
  const preparedWriteFailed = useRef(false);
  const checkoutBusyRef = useRef(false);
  const sendingCartId = useRef<string | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [sendingPreview, setSendingPreview] = useState<PreviewSnapshot | null>(null);
  const [cart, setCart] = useState<CartState>(() => initialSession.kind === 'ready'
    ? initialSession.envelope.cart : createCart(crypto.randomUUID()));
  const cartRef = useRef(cart);
  const preview = useMemo(() => api.ok ? createPreview(createProducts(api.client)) : null, [api]);
  const [, renderPreview] = useState(() => Symbol());
  const mounted = useRef(false);
  const previewGeneration = useRef(0);
  const [addition, setAddition] = useState<{ readonly ok: boolean; readonly message: string } | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const abandonButton = useRef<HTMLButtonElement>(null);
  const restoreAbandonFocus = useRef(false);
  const [abandoning, setAbandoning] = useState(false);
  const title = titleFor(navigation.route);
  const recoveryState = failure !== null ? 'blocked' : recovery ?? 'ready';
  const recoveryBlocksCart = recoveryState !== 'ready';
  function hasPendingAttempt(cartId?: string): boolean {
    return envelopeRef.current?.attempts.some(record => (cartId === undefined || record.cartId === cartId) &&
      (record.state === 'PREPARED' || record.state === 'IN_FLIGHT')) ?? false;
  }
  const pendingAttempt = hasPendingAttempt(cart.cartId);
  const editingBlockedBySend = pendingAttempt || (checkoutBusy && sendingCartId.current === cart.cartId);
  const uncertain = uncertainFor(identityState);
  const awaitingUncertainRecovery = identityState !== null && identityState.needsLogin &&
    identityState.authentication.state !== 'AUTHENTICATED' && cart.ownerSub !== null &&
    identityState.envelope.attempts.some(attempt => attempt.state === 'UNCERTAIN' &&
      attempt.documentId !== DOCUMENT_ID && attempt.cartId === cart.cartId && attempt.ownerSub === cart.ownerSub);
  const riskKey = duplicateRiskKey(identityState);

  function refreshIdentity(): IdentitySnapshot | null {
    const state = identityRef.current?.snapshot() ?? null;
    if (state !== null) {
      envelopeRef.current = state.envelope;
      cartRef.current = state.envelope.cart;
      setCart(state.envelope.cart);
      if (state.blocked) { blockedRef.current = true; setFailure(state.error); }
    }
    setIdentityState(state);
    return state;
  }
  function cancelLogin(): void {
    loginGeneration.current++;
    authentication?.cancel();
    // A fresh coordinator invalidates pending UI preparation without logout or
    // changing A. The cancelled auth generation cannot commit from the old one.
    identityRef.current?.resolveNotice(false);
    identityRef.current = coordinator(hydrateSession({ storage, sessionId: crypto.randomUUID(), documentId: DOCUMENT_ID }));
    if (mounted.current) refreshIdentity();
  }
  async function submitLogin(input: { readonly name: string; readonly entry: PasswordEntry }, trigger: HTMLButtonElement): Promise<string | null> {
    const identity = identityRef.current;
    if (!identity || recoveryBlocksCart) { input.entry.clear(); return 'A autenticação está indisponível enquanto a sessão estiver bloqueada.'; }
    const generation = ++loginGeneration.current;
    noticeTrigger.current = trigger;
    const operation = identity.submitLogin(input);
    await operation;
    if (!mounted.current || generation !== loginGeneration.current) return null;
    const state = refreshIdentity();
    if (state?.notice === null && state.error === null && state.authentication.state === 'AUTHENTICATED') {
      previewGeneration.current++; preview?.invalidate();
      window.location.hash = routeHref({ kind: 'cart' });
    }
    return state?.error ?? null;
  }
  function resolveAccountNotice(accept: boolean): void {
    identityRef.current?.resolveNotice(accept);
    const state = refreshIdentity();
    if (state?.blocked) {
      // Preserve the recovery impediment and A, but release the modal so the
      // recovery actions remain reachable after a refused discard write.
      cancelLogin(); returnFocus.current = true; return;
    }
    if (state?.notice !== null) return;
    if (accept) setCheckoutNotice(null);
    returnFocus.current = true;
    if (accept && state?.error === null && state.authentication.state === 'AUTHENTICATED') {
      previewGeneration.current++; preview?.invalidate();
      window.location.hash = routeHref({ kind: 'cart' });
    } else if (accept && state?.authentication.state === 'ANONYMOUS') {
      window.location.hash = routeHref({ kind: 'cart' });
    }
  }
  useEffect(() => {
    if (identityState?.notice || !returnFocus.current) return;
    returnFocus.current = false;
    const trigger = noticeTrigger.current;
    if (trigger?.isConnected && !trigger.hasAttribute('disabled')) trigger.focus();
    else (authentication?.snapshot().state === 'ANONYMOUS' ? enterLink.current : headingRef.current)?.focus();
  }, [identityState, authentication]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (mounted.current) refreshIdentity(); }, 1000);
    const update = () => { if (mounted.current) refreshIdentity(); };
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); authentication?.cancel(); };
  }, [authentication]);

  useEffect(() => {
    if (abandoning || !restoreAbandonFocus.current) return;
    restoreAbandonFocus.current = false;
    (abandonButton.current ?? headingRef.current)?.focus();
  }, [abandoning]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; previewGeneration.current++; preview?.invalidate(); checkoutRef.current?.dispose(); };
  }, [preview]);

  function persistCart(nextCart: SessionCart): boolean {
    const current = envelopeRef.current;
    if (current === null || blockedRef.current) return false;
    const next = { ...current, revision: current.revision + 1, cart: nextCart };
    const written = storage.write(next);
    if (!written.ok) { blockedRef.current = true; setFailure(written.message); return false; }
    const durable = identityRef.current?.snapshot().envelope ?? next;
    envelopeRef.current = durable;
    cartRef.current = durable.cart;
    setCart(durable.cart);
    setIdentityState(identityRef.current?.snapshot() ?? null);
    return true;
  }

  function acceptRecovery(result: HydratedSession): void {
    checkoutRef.current?.dispose();
    preparedWriteFailed.current = false;
    setCheckoutNotice(null); setSendingPreview(null);
    loginGeneration.current++;
    authentication?.logout();
    identityRef.current = coordinator(result);
    setIdentityState(identityRef.current?.snapshot() ?? null);
    setAbandoning(false);
    setAddition(null);
    previewGeneration.current++;
    preview?.invalidate();
    if (result.kind === 'blocked') { blockedRef.current = true; setFailure(result.message); return; }
    envelopeRef.current = result.envelope;
    cartRef.current = result.envelope.cart;
    setCart(result.envelope.cart);
    blockedRef.current = false;
    setFailure(null);
  }

  function runCommand(command: CartCommand): CartCommandResult {
    setAddition(null);
    if (sendingCartId.current === cartRef.current.cartId || recoveryBlocksCart || blockedRef.current ||
        preparedWriteFailed.current || hasPendingAttempt(cartRef.current.cartId)) return { ok: false, cart: cartRef.current,
      error: 'Não é possível editar o carrinho durante o impedimento de recuperação ou de envio.' };
    // All UI paths share the latest accepted state, including events in one tick.
    // US4 can bind identity in this same command path before publishing new items.
    if (identityRef.current?.snapshot().notice) return { ok: false, cart: cartRef.current, error: 'Resolva o aviso de descarte antes de editar.' };
    const result = commandCartAsOwner(cartRef.current, command, authentication?.snapshot() ?? { state: 'ANONYMOUS', ownerSub: null, bearer: null });
    if (result.ok && result.cart !== cartRef.current) {
      setCheckoutNotice(null); setSendingPreview(null);
      previewGeneration.current++;
      const savedWarnings = envelopeRef.current?.cart.warnings ?? [];
      const warnings = result.cart.lines.length === 0
        ? savedWarnings.filter((warning) => warning !== 'ITEM_UNAVAILABLE')
        : savedWarnings;
      if (!persistCart({ ...result.cart, warnings: warnings.includes('PREVIEW_STALE') ? warnings : [...warnings, 'PREVIEW_STALE'] })) {
        preview?.invalidate();
        return { ok: false, cart: cartRef.current, error: 'Não foi possível preservar a alteração. O carrinho anterior foi mantido.' };
      }
      preview?.invalidate();
    }
    return result;
  }

  function addProduct(product: CatalogProduct): void {
    const result = runCommand({ kind: 'add', product, quantity: '1' });
    setAddition({ ok: result.ok, message: result.ok ? 'A quantidade foi atualizada no carrinho.' : result.error });
  }

  function refreshPreview(): void {
    if (sendingCartId.current === cartRef.current.cartId || preview === null || recoveryBlocksCart ||
        blockedRef.current || preparedWriteFailed.current || hasPendingAttempt(cartRef.current.cartId)) return;
    setCheckoutNotice(null); setSendingPreview(null);
    const generation = ++previewGeneration.current;
    const selected = cartRef.current;
    const pending = preview.refresh(selected);
    renderPreview(Symbol());
    void pending.then(() => {
      if (!mounted.current || blockedRef.current || generation !== previewGeneration.current || envelopeRef.current === null || cartRef.current !== selected) return;
      const snapshot = preview.snapshot(selected);
      // A newer refresh may still be pending. Do not persist a partial projection.
      if (snapshot.state === 'REFRESHING') return;
      const unavailable = snapshot.lines.some((line) => line.condition === 'MISSING' || line.condition === 'INVALID_PRICE') ||
        (snapshot.lines.some((line) => line.condition === 'READ_FAILED') && envelopeRef.current.cart.warnings.includes('ITEM_UNAVAILABLE'));
      const saved = persistCart({ ...selected,
        lines: snapshot.lines.map(({ productId, name, quantity, price }) => ({ productId, name, quantity, price })),
        warnings: unavailable ? ['PREVIEW_STALE', 'ITEM_UNAVAILABLE'] : ['PREVIEW_STALE'],
      });
      if (!saved) preview.invalidate();
      renderPreview(Symbol());
    });
  }

  function confirmOrder(decisionKey: string | null): void {
    if (checkoutBusyRef.current || recoveryBlocksCart || blockedRef.current || preparedWriteFailed.current || hasPendingAttempt()) return;
    const state = refreshIdentity(), intent = identityRef.current?.confirm();
    if (state?.notice !== null || intent?.kind === 'BLOCKED') return;
    if (intent?.kind === 'AUTHENTICATION_REQUIRED') {
      if (decisionKey !== null) setCheckoutNotice('Autenticação necessária. Entre novamente antes de confirmar.');
      else window.location.hash = routeHref({ kind: 'login' });
      return;
    }
    if (intent?.kind !== 'CHECKOUT_REQUIRED' || !api.ok || authentication === null) return;
    if (decisionKey !== duplicateRiskKey(state)) return;
    const http = api.client;
    const session = hydrateSession({ storage, sessionId: crypto.randomUUID(), documentId: DOCUMENT_ID });
    if (session.kind !== 'ready') { blockedRef.current = true; setFailure(session.message); return; }
    // A synchronous UI lease precedes any await or reentrant DOM activation.
    checkoutBusyRef.current = true; setCheckoutBusy(true);
    sendingCartId.current = session.envelope.cart.cartId;
    setCheckoutNotice(null); setSendingPreview(null);
    previewGeneration.current++; preview?.invalidate();
    try {
      checkoutRef.current?.dispose();
      let observed = false;
      let handled: ResultHandle | null = null;
      function publishResult(handle: ResultHandle | null): void {
        const result = checkout.snapshot(), known = result.knownResult;
        if (result.preparedWriteFailed) preparedWriteFailed.current = true;
        const latest = refreshIdentity();
        if (latest?.authentication.ownerSub === state?.authentication.ownerSub) setCheckoutNotice(result.notice);
        if (known?.kind === 'CONFIRMED' && handle !== null &&
            result.envelope.attempts.some(a => a.attemptId === handle.attemptId &&
              a.state === 'CONFIRMED' && a.confirmation.id === known.order.id)) {
          setSendingPreview(null);
          window.location.hash = routeHref({ kind: 'confirmation', localAttemptId: handle.attemptId });
          setNavigation(currentNavigation());
        }
      }
      const checkout = createCheckout({ session, storage, http, products: createProducts(http), authentication,
        newAttemptId: () => crypto.randomUUID(),
        onResultHandled(handle, late, changed) {
          if (!observed) { handled = handle; return; }
          try {
            if (late && changed && mounted.current && checkoutRef.current === checkout) {
              flushSync(() => publishResult(handle));
            }
          } finally { reportHandledResult(handle); }
        },
        sendPrepared: async (attempt, transport) => {
          // The coordinator has already persisted PREPARED/IN_FLIGHT. Publish
          // those fresh observations while the response is still pending.
          const latest = refreshIdentity();
          if (!mounted.current || latest === null || latest.blocked) {
            return { kind: 'failure', reason: 'configuration', status: null, path: null } as const;
          }
          const selected = latest.envelope.cart, projection = projectPreview(selected);
          setSendingPreview({ ...projection, cartId: selected.cartId, cartRevision: selected.revision,
            state: 'CURRENT', ready: projection.eligible });
          return sendPreparedOrder(attempt, transport);
        } });
      checkoutRef.current = checkout;
      // No mount, navigation, login, timer or effect calls this action.
      function finishObservation(failed: boolean): void {
        observed = true;
        try {
          checkoutBusyRef.current = false;
          sendingCartId.current = null;
          if (mounted.current && checkoutRef.current === checkout) flushSync(() => {
            setCheckoutBusy(false);
            if (failed) setCheckoutNotice('Não foi possível estabelecer o resultado. Os dados foram preservados, sem reenvio.');
            else publishResult(handled);
          });
        } finally {
          if (handled !== null) reportHandledResult(handled);
        }
      }
      void checkout.confirm({ acknowledgeDuplicateRisk: decisionKey !== null }).then(
        () => finishObservation(false), () => finishObservation(true));
    } catch {
      checkoutBusyRef.current = false; setCheckoutBusy(false);
      sendingCartId.current = null;
      setCheckoutNotice('Não foi possível preparar a confirmação. O carrinho foi preservado.');
    }
  }

  function visibleConfirmation(): ConfirmedAttempt | null {
    if (navigation.route.kind !== 'confirmation' || recoveryBlocksCart) return null;
    const identity = identityRef.current, key = navigation.route.localAttemptId;
    if (identity === null || identity.snapshot().blocked) return null;
    // Projection checks the live authenticated owner; lookup uses the local
    // attempt key, never an arbitrary order ID supplied by the address.
    return identity.project().attempts.find((a): a is ConfirmedAttempt => a.state === 'CONFIRMED' && a.attemptId === key) ?? null;
  }

  useEffect(() => {
    const update = () => {
      const next = currentNavigation();
      canonicalizeNavigation(next);
      setNavigation(current => current.href === next.href && (!next.recovered || current.recovered) ? current : next);
    };
    const unsubscribe = subscribeNavigation(update);
    update();
    return unsubscribe;
  }, []);

  useLayoutEffect(() => {
    document.title = title + ' | E-commerce — SDD';
    headingRef.current?.focus();
  }, [title, navigation.href, navigation.recovered]);

  return (
    <>
      <a className="skip-link" href="#conteudo" onClick={(event) => {
        event.preventDefault();
        mainRef.current?.focus();
      }}>Pular para o conteúdo</a>
      <header className="site-header">
        <div className="layout site-header__content">
          <a className="brand" href={routeHref({ kind: 'catalog' })} rel="noopener" aria-label="E-commerce — SDD, catálogo">
            <span className="brand__mark" aria-hidden="true">E</span>
            <span>E-commerce — SDD</span>
          </a>
          <nav aria-label="Navegação principal">
            <ul className="nav-list">
              <li><a href={routeHref({ kind: 'catalog' })} rel="noopener" aria-current={navigation.route.kind === 'catalog' ? 'page' : undefined}>Catálogo</a></li>
              <li><a href={routeHref({ kind: 'cart' })} rel="noopener" aria-current={navigation.route.kind === 'cart' ? 'page' : undefined}>Carrinho</a></li>
              <li><a ref={enterLink} href={routeHref({ kind: 'login' })} rel="noopener" aria-current={navigation.route.kind === 'login' ? 'page' : undefined}>Entrar</a></li>
              {identityState?.authentication.ownerSub !== null && identityState?.authentication.ownerSub !== undefined &&
                identityState.authentication.state !== 'REJECTED' && <li><button type="button" onClick={event => {
                noticeTrigger.current = event.currentTarget;
                identityRef.current?.requestLogout();
                const state = refreshIdentity();
                if (state?.notice === null) { cancelLogin(); window.location.hash = routeHref({ kind: 'cart' }); enterLink.current?.focus(); }
              }}>Sair</button></li>}
            </ul>
          </nav>
        </div>
      </header>
      <main id="conteudo" className="layout main-content" tabIndex={-1} ref={mainRef} aria-labelledby="page-title">
        <h1 id="page-title" tabIndex={-1} ref={headingRef}>{title}</h1>
        {navigation.recovered && (
          <Status kind="error" title="Não foi possível abrir esse endereço">
            <p>Você está no catálogo. Use a navegação para continuar.</p>
          </Status>
        )}
        {recoveryState !== 'ready' && <RecoveryNotice state={recoveryState} {...(failure !== null ? { message: failure } : {})} />}
        {failure !== null && <div>
          <button type="button" onClick={() => acceptRecovery(hydrateSession({ storage, sessionId: crypto.randomUUID(), documentId: DOCUMENT_ID }))}>Tentar recuperar novamente</button>
          <button type="button" ref={abandonButton} onClick={() => setAbandoning(true)}>Abandonar estado local</button>
        </div>}
        {checkoutBusy && navigation.route.kind !== 'cart' && <Status kind="loading" title="Confirmando pedido">
          <p>Aguarde o resultado. A composição permanece bloqueada durante a operação.</p>
        </Status>}
        {!recoveryBlocksCart && <UncertainResult attempts={uncertain} />}
        {!recoveryBlocksCart && awaitingUncertainRecovery && <Status kind="info" title="Resultado incerto na retomada">
          <p>O envio anterior pode ter criado um pedido. Entre novamente para consultar os detalhes da tentativa.</p>
        </Status>}
        {pendingAttempt && !checkoutBusy && <Status kind="blocked" title="Retomada do envio indisponível">
          <p>Há um registro de envio preservado sem resultado estabelecido. Edições e confirmação permanecem bloqueadas.</p>
          <p>Recarregar ou fechar a aba não cancela nem comprova a ausência de pedido.</p>
        </Status>}
        {navigation.route.kind === 'cart' && !recoveryBlocksCart && <>
          {cart.ownerSub !== null && <>
            <p>Titular do carrinho: <output aria-label="Titular do carrinho">{cart.ownerSub}</output></p>
            {identityState?.needsLogin !== false && <Status kind="info" title="Autenticação necessária para confirmar"><p>Entre novamente na conta vinculada antes de confirmar. O vínculo e os itens foram preservados.</p></Status>}
          </>}
          {envelopeRef.current?.cart.warnings.includes('ITEM_UNAVAILABLE') && <Status kind="blocked" title="Item sinalizado no carrinho">
            <p>Foi preservado um aviso de item indisponível. Atualize a prévia para verificar as condições atuais.</p>
          </Status>}
          <p className="page-note">Os itens são preservados na sessão desta aba. Fechar ou abandonar o estado local não cancela nem desfaz pedido.</p>
          <p className="page-note">Abas independentes não são sincronizadas. Duplicar uma aba ou restaurar o navegador pode recuperar dados; não há garantia de recuperação ou apagamento nesses casos.</p>
        </>}
        {addition !== null && (navigation.route.kind === 'catalog' || navigation.route.kind === 'product') && (
          <Status kind={addition.ok ? 'success' : 'error'}
            title={addition.ok ? 'Produto adicionado ao carrinho' : 'Não foi possível adicionar ao carrinho'}>
            <p>{addition.message}</p>
          </Status>
        )}
        {!api.ok ? (
          <Status kind="blocked" title="Aplicação indisponível">
            <p>Não foi possível iniciar a aplicação. Tente acessá-la novamente mais tarde.</p>
          </Status>
        ) : recoveryBlocksCart && ['cart', 'login', 'confirmation'].includes(navigation.route.kind) ? null
          : <RouteContent route={navigation.route} http={api.client} cart={cart}
          preview={sendingPreview?.cartId === cart.cartId && sendingPreview.cartRevision === cart.revision ? sendingPreview : preview?.snapshot(cart) ?? null}
          onAdd={addProduct} onCommand={runCommand} onRefresh={refreshPreview} needsLogin={identityState?.needsLogin !== false}
          checkoutBusy={checkoutBusy && editingBlockedBySend}
          checkoutBlocked={editingBlockedBySend || blockedRef.current || preparedWriteFailed.current || recoveryBlocksCart}
          confirmDisabled={checkoutBusy || hasPendingAttempt()}
          checkoutNotice={checkoutNotice} confirmation={visibleConfirmation()}
          confirmedOwner={identityState?.authentication.state === 'AUTHENTICATED' ? identityState.authentication.ownerSub : null}
          onConfirm={confirmOrder} riskKey={riskKey}
          login={<Login onSubmit={submitLogin} onLeave={cancelLogin} onCancel={() => { cancelLogin(); window.location.hash = routeHref({ kind: 'cart' }); }} />} />}
        {navigation.route.kind === 'confirmation' && (
          <p className="page-note">Abrir este endereço não confirma nem reenvia um pedido.</p>
        )}
      </main>
      {identityState?.notice && <AccountNotice notice={identityState.notice} onResolve={resolveAccountNotice} />}
      {abandoning && <DecisionDialog title="Abandonar o estado local desta aba?"
        description="Isso descarta o carrinho e os dados que não puderem ser recuperados. Registros válidos de tentativas são mantidos. O abandono não cancela nem desfaz pedido e não comprova ausência de compra no servidor. Dados inválidos descartados não poderão ser recuperados."
        acceptLabel="Abandonar estado local e continuar" onResolve={accept => {
          restoreAbandonFocus.current = true;
          if (accept) acceptRecovery(abandonLocalSession({ sessionId: crypto.randomUUID(), documentId: DOCUMENT_ID }));
          else setAbandoning(false);
        }} />}
      <footer className="site-footer"><div className="layout">E-commerce — SDD</div></footer>
    </>
  );
}
