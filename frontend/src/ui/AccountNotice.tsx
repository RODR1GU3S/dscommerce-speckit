import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import type { IdentityNotice } from '../domain/identity';

export function AccountNotice({ notice, onResolve }: {
  readonly notice: IdentityNotice;
  readonly onResolve: (accept: boolean) => void;
}) {
  return <DecisionDialog title="Descartar o carrinho para sair ou trocar de conta?"
    description="Aceitar descarta o carrinho atual. Os itens não serão transferidos à outra conta nem mantidos como carrinho anônimo."
    acceptLabel="Descartar carrinho e continuar" onResolve={onResolve}>
    {notice.doesNotUndoSend && <p>Descartar não cancela nem desfaz um envio anterior. A tentativa e seu resultado continuam vinculados ao titular original.</p>}
  </DecisionDialog>;
}

export function DecisionDialog({ title, description, acceptLabel, onResolve, children, returnFocus }: {
  readonly title: string;
  readonly description: string;
  readonly acceptLabel: string;
  readonly onResolve: (accept: boolean) => void;
  readonly children?: ReactNode;
  readonly returnFocus?: HTMLButtonElement;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const accept = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal(); cancel.current?.focus();
    return () => { if (element?.open) element.close(); };
  }, []);
  function resolve(accepted: boolean): void {
    if (returnFocus) {
      dialog.current?.close();
      returnFocus.focus();
    }
    onResolve(accepted);
  }
  return <dialog ref={dialog} aria-labelledby={id + '-title'} aria-describedby={id + '-description'}
    onCancel={event => { event.preventDefault(); resolve(false); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      if (event.shiftKey && document.activeElement === cancel.current) { event.preventDefault(); accept.current?.focus(); }
      else if (!event.shiftKey && document.activeElement === accept.current) { event.preventDefault(); cancel.current?.focus(); }
    }}>
    <h2 id={id + '-title'}>{title}</h2>
    <p id={id + '-description'}>{description}</p>
    {children}
    <div className="form-actions">
      <button ref={cancel} type="button" onClick={() => resolve(false)}>Cancelar</button>
      <button ref={accept} type="button" onClick={() => resolve(true)}>{acceptLabel}</button>
    </div>
  </dialog>;
}
