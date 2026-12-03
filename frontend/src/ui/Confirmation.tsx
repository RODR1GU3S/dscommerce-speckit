import type { OrderAttempt } from '../session/envelope';
import { belongsToOwner } from '../domain/resultGuards';
import { Status } from './Status';

export type ConfirmedAttempt = Extract<OrderAttempt, { state: 'CONFIRMED' }>;

/** Only the validated record selected for the authenticated owner reaches this view. */
export function Confirmation({ attempt, ownerSub }: {
  readonly attempt: ConfirmedAttempt | null;
  readonly ownerSub: string | null;
}) {
  if (attempt === null || !belongsToOwner(attempt, ownerSub)) return <Status kind="info" title="Confirmação indisponível">
    <p>Não há uma confirmação disponível para apresentar nesta página.</p>
    <p>Isso não comprova a ausência de um pedido enviado anteriormente.</p>
  </Status>;
  const order = attempt.confirmation;
  return <section aria-label="Confirmação do pedido">
    <Status kind="success" title="Pedido confirmado">
      <p>Identificador do pedido: <output aria-label="Identificador do pedido">{order.id}</output></p>
      <p>Titular do pedido: <output aria-label="Titular do pedido">{order.accountId}</output></p>
      <p>Instante de criação (UTC): <time dateTime={order.createdAt}>{order.createdAt}</time></p>
      <p>Estado do pedido: <output aria-label="Estado do pedido">Aguardando pagamento</output></p>
      <p>Total do pedido: <output aria-label="Total do pedido">{order.total}</output></p>
    </Status>
    {order.items.map((item, index) => <article key={item.productId} className="status">
      <h2>Item {index + 1}</h2>
      <p>Identificador do produto: {item.productId}</p>
      <p>Nome de consulta: {attempt.snapshot.items[index]?.name}</p>
      <p className="page-note">Este rótulo vem da consulta do consumidor e pode diferir do nome na data da compra.</p>
      <p>Quantidade: <output aria-label="Quantidade">{item.quantity}</output></p>
      <p>Preço unitário: <output aria-label="Preço unitário">{item.unitPrice}</output></p>
      <p>Subtotal: <output aria-label="Subtotal">{item.subtotal}</output></p>
    </article>)}
  </section>;
}
