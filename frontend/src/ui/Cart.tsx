import { useEffect, useId, useRef, useState } from 'react';
import { exact } from '../domain/exact';
import type { CartCommand, CartCommandResult, CartState } from '../domain/cart';
import type { PreviewLine, PreviewSnapshot } from '../domain/preview';
import { routeHref } from './navigation';
import { Status } from './Status';

export interface CartProps {
  readonly cart: CartState;
  readonly preview: PreviewSnapshot;
  readonly onCommand: (command: CartCommand) => CartCommandResult;
  readonly onRefresh: () => void;
  readonly onConfirm?: (trigger: HTMLButtonElement) => void;
  readonly needsLogin?: boolean;
  readonly disabled?: boolean;
  readonly confirmDisabled?: boolean;
  readonly confirmBusy?: boolean;
  readonly showPreviewNotice?: boolean;
}

function CartItem({ line, onCommand, disabled }: {
  readonly line: PreviewLine;
  readonly onCommand: CartProps['onCommand'];
  readonly disabled: boolean;
}) {
  const titleId = useId();
  const quantityId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState(String(line.quantity));
  const draftRef = useRef(draft);
  const dirty = useRef(false);
  const [error, setError] = useState<string | null>(null);

  function restore(value: string): void {
    draftRef.current = value;
    dirty.current = false;
    setDraft(value);
  }

  useEffect(() => {
    restore(String(line.quantity));
    setError(null);
  }, [line.quantity]);

  function apply(command: CartCommand): void {
    const result = onCommand(command);
    const accepted = result.cart.lines.find((item) => item.productId === line.productId);
    restore(String(accepted?.quantity ?? line.quantity));
    setError(result.ok ? null : result.error);
  }

  function commit(): void {
    // Enter followed by blur commits once, including a rejected/empty buffer.
    if (!dirty.current) return;
    dirty.current = false;
    apply({ kind: 'set-quantity', productId: line.productId, quantity: draftRef.current });
  }

  return (
    <article className="status" aria-labelledby={titleId} style={{ minInlineSize: 0 }}>
      <h2 id={titleId}>{line.name}</h2>
      <p>Identificador: {line.productId}</p>
      <p>Preço de prévia: <output aria-label="Preço de prévia">
        {line.price.cents === null ? line.price.lexeme : exact.formatCents(line.price.cents)}
      </output></p>
      <div style={{ maxInlineSize: '18rem', minInlineSize: 0, marginBlockEnd: '0.75rem' }}>
        <label htmlFor={quantityId}>Quantidade</label>
        <input id={quantityId} type="text" inputMode="numeric" autoComplete="off" value={draft} disabled={disabled}
          aria-invalid={error !== null ? true : undefined}
          aria-describedby={error !== null ? errorId : undefined}
          aria-errormessage={error !== null ? errorId : undefined}
          onChange={(event) => {
            draftRef.current = event.target.value;
            dirty.current = true;
            setDraft(event.target.value);
          }}
          onBlur={commit}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commit(); } }}
          style={{ display: 'block', inlineSize: '100%', minInlineSize: 0, padding: '0.6rem', minBlockSize: '44px' }} />
      </div>
      {error !== null && <div id={errorId}>
        <Status kind="error" title="Não foi possível alterar o item"><p>{error}</p></Status>
      </div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBlockEnd: '0.75rem' }}>
        <button type="button" disabled={disabled} onClick={() => apply({ kind: 'decrement', productId: line.productId })}
          style={{ minBlockSize: '44px', maxInlineSize: '100%' }}>Diminuir quantidade</button>
        <button type="button" disabled={disabled} onClick={() => apply({ kind: 'increment', productId: line.productId })}
          style={{ minBlockSize: '44px', maxInlineSize: '100%' }}>Aumentar quantidade</button>
        <button type="button" disabled={disabled} onClick={() => apply({ kind: 'remove', productId: line.productId })}
          style={{ minBlockSize: '44px', maxInlineSize: '100%' }}>Remover</button>
      </div>
      {line.condition === 'MISSING' && <p>Produto não encontrado. Remova este item para continuar.</p>}
      {line.condition === 'INVALID_PRICE' && <p>Preço inválido para compra. Atualize a prévia ou remova este item.</p>}
      {line.condition === 'READ_FAILED' && <p>Não foi possível consultar este item. A prévia não está atualizada.</p>}
      {line.condition === 'AVAILABLE' && line.subtotal === null && <p>Subtotal não representável.</p>}
      <p>Subtotal de prévia: <output aria-label="Subtotal de prévia">
        {line.subtotal === null ? 'Indisponível' : exact.formatCents(line.subtotal)}
      </output></p>
    </article>
  );
}

function PreviewNotice({ preview }: { readonly preview: PreviewSnapshot }) {
  switch (preview.state) {
    case 'REFRESHING':
      return <Status kind="loading" title="Atualizando prévia"><p>Os itens são mantidos durante a leitura dos preços.</p></Status>;
    case 'STALE':
      return <Status kind="error" title="Prévia não atualizada">
        <p>Atualize a prévia quando desejar. Os itens foram preservados.</p>
      </Status>;
    case 'BLOCKED':
      return <Status kind="blocked" title="Prévia bloqueada">
        <p>Valor de prévia indisponível ou não representável. Verifique os itens sinalizados.</p>
        <p>Corrija a situação e atualize a prévia, ou remova o item por ação explícita.</p>
      </Status>;
    case 'CURRENT':
      return <Status kind="success" title="Prévia atualizada"><p>O preço pode mudar até o registro do pedido.</p></Status>;
    case 'UNCHECKED':
      return <Status kind="info" title="Prévia ainda não atualizada"><p>Os valores conhecidos são uma estimativa. Atualize a prévia para consultar os preços.</p></Status>;
  }
}

/** Presentation/interaction only: all accepted values and calculations come from the domain. */
export function Cart({ cart, preview, onCommand, onRefresh, onConfirm, needsLogin = false, disabled = false,
  confirmDisabled = false, confirmBusy = false, showPreviewNotice = true }: CartProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const catalogueRef = useRef<HTMLAnchorElement>(null);
  const focusAfterRemoval = useRef(false);
  const confirmNoticeId = useId();
  const previewBlocksConfirmation = preview.state === 'REFRESHING' || preview.state === 'BLOCKED' ||
    (preview.state === 'STALE' && preview.lines.some(line => line.condition === 'READ_FAILED'));
  const confirmationDisabled = disabled || confirmDisabled || previewBlocksConfirmation ||
    cart.lines.length === 0 || onConfirm === undefined;

  useEffect(() => {
    if (!focusAfterRemoval.current) return;
    focusAfterRemoval.current = false;
    const next = listRef.current?.querySelector<HTMLInputElement>('input');
    if (next) next.focus(); else catalogueRef.current?.focus();
  }, [cart.revision]);

  function dispatch(command: CartCommand): CartCommandResult {
    const result = onCommand(command);
    if (command.kind === 'remove' && result.ok) focusAfterRemoval.current = true;
    return result;
  }

  return (
    <section aria-label="Itens e prévia do carrinho">
      {preview.lines.length === 0 ? (
        <Status kind="empty" title="Carrinho vazio"><p>Nenhum item selecionado. Continue no catálogo quando desejar.</p></Status>
      ) : showPreviewNotice ? <PreviewNotice preview={preview} /> : null}
      <div ref={listRef}>
        {preview.lines.map((line) => <CartItem key={line.productId} line={line} onCommand={dispatch} disabled={disabled} />)}
      </div>
      <p>Total de prévia: <output aria-label="Total de prévia">
        {preview.total === null ? 'Indisponível' : exact.formatCents(preview.total)}
      </output></p>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem', marginBlockEnd: '1rem' }}>
        <button type="button" onClick={onRefresh} disabled={disabled || preview.lines.length === 0}
          style={{ minBlockSize: '44px', maxInlineSize: '100%' }}>Atualizar prévia</button>
        <button type="button" disabled={confirmationDisabled && !confirmBusy} aria-disabled={confirmBusy || undefined}
          onClick={event => {
            if (!confirmBusy && !confirmationDisabled) onConfirm?.(event.currentTarget);
          }} aria-describedby={confirmNoticeId}
          style={{ minBlockSize: '44px', maxInlineSize: '100%' }}>Confirmar pedido</button>
        <a ref={catalogueRef} href={routeHref({ kind: 'catalog' })} rel="noopener">Continuar no catálogo</a>
      </div>
      <p id={confirmNoticeId} className="page-note">{needsLogin ? 'Entre na conta para continuar. Autenticar não envia o pedido.' : 'Confirmar atualiza os itens e envia o pedido. O preço definitivo pode diferir da prévia.'}</p>
    </section>
  );
}
