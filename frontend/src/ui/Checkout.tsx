import { useState } from 'react';
import type { CartProps } from './Cart';
import { Cart } from './Cart';
import { Status } from './Status';
import { DecisionDialog } from './AccountNotice';

export interface CheckoutProps extends Omit<CartProps, 'disabled' | 'confirmBusy' | 'showPreviewNotice' | 'onConfirm'> {
  readonly busy: boolean;
  readonly blocked: boolean;
  readonly notice: string | null;
  readonly riskKey: string | null;
  readonly onConfirm: (decisionKey: string | null) => void;
}

/** Presentation only: the shell starts the existing coordinator on explicit activation. */
export function Checkout({ busy, blocked, notice, riskKey, onConfirm, ...cart }: CheckoutProps) {
  const [decision, setDecision] = useState<{ key: string; trigger: HTMLButtonElement } | null>(null);
  return <>
    <section role="status" aria-live="polite" aria-atomic="true" className={busy ? 'status status--loading' : undefined}>
      {busy && <>
        <h2>Confirmando pedido</h2>
        <div className="status__body">
          <p>Aguarde a atualização dos itens e o resultado do envio. A composição permanece bloqueada.</p>
        </div>
      </>}
    </section>
    {!busy && notice !== null && <Status kind="error" title="Aviso da confirmação"><p>{notice}</p></Status>}
    <div aria-busy={busy}>
      <Cart {...cart} disabled={busy || blocked} confirmBusy={busy} showPreviewNotice={!busy && notice === null}
        onConfirm={trigger => {
          if (riskKey === null) onConfirm(null);
          else setDecision({ key: riskKey, trigger });
        }} />
    </div>
    {decision !== null && <DecisionDialog title="Confirmar outro envio?"
      description="O envio anterior pode ter criado um pedido. Um novo envio pode criar outro pedido."
      acceptLabel="Enviar novo pedido" returnFocus={decision.trigger} onResolve={accept => {
        setDecision(null);
        if (accept && !blocked && !busy && decision.key === riskKey) onConfirm(decision.key);
      }} />}
  </>;
}
