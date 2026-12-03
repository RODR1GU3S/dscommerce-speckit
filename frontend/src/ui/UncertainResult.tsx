import type { OrderAttempt } from '../session/envelope';
import { Status } from './Status';

export function UncertainResult({ attempts }: { readonly attempts: readonly OrderAttempt[] }) {
  if (attempts.length === 0) return null;
  return <>
    <Status kind="info" title="Resultado incerto">
      <p>O envio anterior pode ter criado um pedido. Fechar ou descartar o carrinho não desfaz o envio.</p>
    </Status>
    <section aria-label="Tentativa incerta">
      {attempts.map(attempt => <div key={attempt.attemptId}>
        <p>Titular: {attempt.ownerSub}</p>
        {attempt.snapshot.items.map(item => <article key={item.productId}>
          <p>{item.name} ({item.productId})</p>
          <p>{`Quantidade: ${item.quantity}`}</p>
        </article>)}
      </div>)}
    </section>
  </>;
}
