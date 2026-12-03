import type { OrderAttempt } from '../session/envelope';

type ResultContext = Pick<OrderAttempt, 'attemptId' | 'cartId' | 'cartRevision' | 'authEpoch' | 'documentId'> &
  { readonly ownerSub: string | null };

export function canApplyResult(attempt: OrderAttempt, context: ResultContext): boolean {
  return (attempt.state === 'IN_FLIGHT' || attempt.state === 'UNCERTAIN') &&
    attempt.attemptId === context.attemptId && belongsToOwner(attempt, context.ownerSub) &&
    attempt.cartId === context.cartId && attempt.cartRevision === context.cartRevision &&
    attempt.authEpoch === context.authEpoch && attempt.documentId === context.documentId;
}

export function belongsToOwner(attempt: OrderAttempt, ownerSub: string | null): boolean {
  return ownerSub !== null && attempt.ownerSub === ownerSub && attempt.snapshot.ownerSub === ownerSub &&
    (attempt.state !== 'CONFIRMED' || attempt.confirmation.accountId === ownerSub);
}
