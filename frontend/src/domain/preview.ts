/** Public product observations and cart preview only; no order or UI effects. */
import { calculateCartAmounts } from './cart';
import { createReadGeneration } from './readGeneration';
import type { CartLine, CartState } from './cart';
import type { CanonicalId, Money } from './types';
import type { ProductDetail, ProductPrice, ProductsClient } from '../api/products';

export type ProductCondition = 'AVAILABLE' | 'MISSING' | 'INVALID_PRICE' | 'READ_FAILED';

export type ProductObservation =
  | { readonly productId: CanonicalId; readonly kind: 'AVAILABLE'; readonly product: ProductDetail }
  | { readonly productId: CanonicalId; readonly kind: 'INVALID_PRICE'; readonly product?: ProductDetail }
  | { readonly productId: CanonicalId; readonly kind: 'MISSING' | 'READ_FAILED'; readonly product?: ProductDetail };

export interface PreviewLine extends CartLine {
  readonly condition: ProductCondition;
  readonly subtotal: Money | null;
}

export interface PreviewProjection {
  readonly lines: readonly PreviewLine[];
  readonly total: Money | null;
  /** Calculability of nonempty lines only, never authentication/order permission. */
  readonly eligible: boolean;
}

export type PreviewState = 'UNCHECKED' | 'REFRESHING' | 'CURRENT' | 'STALE' | 'BLOCKED';

export interface PreviewSnapshot extends PreviewProjection {
  readonly cartId: string;
  readonly cartRevision: number;
  readonly state: PreviewState;
  /** Current and nonempty, without claiming a frozen price or order permission. */
  readonly ready: boolean;
}

function copyPrice(price: ProductPrice): ProductPrice {
  return Object.freeze({ lexeme: price.lexeme, cents: price.cents, eligible: price.eligible });
}

/**
 * Without observations this is a local estimate using known prices. With an
 * observation set, a missing/ambiguous entry is a failed read, not an omitted line.
 */
export function projectPreview(cart: CartState, observations?: readonly ProductObservation[]): PreviewProjection {
  const byId = new Map<CanonicalId, ProductObservation | null>();
  for (const observation of observations ?? []) {
    byId.set(observation.productId, byId.has(observation.productId) ? null : observation);
  }

  const observedLines = cart.lines.map((line) => {
    let condition: ProductCondition = line.price.eligible ? 'AVAILABLE' : 'INVALID_PRICE';
    let product: ProductDetail | undefined;
    if (observations !== undefined) {
      const observation = byId.get(line.productId);
      if (!observation) condition = 'READ_FAILED';
      else if (observation.kind === 'AVAILABLE' || observation.kind === 'INVALID_PRICE') {
        if (observation.product !== undefined && observation.product.id !== line.productId) {
          condition = 'READ_FAILED';
        } else {
          product = observation.product;
          condition = observation.kind === 'AVAILABLE' && product?.price.eligible
            ? 'AVAILABLE' : 'INVALID_PRICE';
        }
      } else condition = observation.kind;
    }
    return Object.freeze({
      productId: line.productId,
      name: product?.name ?? line.name,
      quantity: line.quantity,
      price: copyPrice(product?.price ?? line.price),
      condition,
    });
  });

  // Mask unavailable lines only for arithmetic; retain their actual known price
  // and condition in the public projection, including the original invalid lexeme.
  const amounts = calculateCartAmounts(observedLines.map((line) => line.condition === 'AVAILABLE' ? line : {
    ...line, price: { ...line.price, eligible: false },
  }));
  const lines = observedLines.map((line, index): PreviewLine => Object.freeze({
    ...line, subtotal: amounts.subtotals[index] ?? null,
  }));
  return Object.freeze({
    lines: Object.freeze(lines),
    total: amounts.total,
    eligible: lines.length > 0 && amounts.total !== null && lines.every((line) => line.condition === 'AVAILABLE'),
  });
}

function copyCart(cart: CartState): CartState {
  return Object.freeze({
    cartId: cart.cartId,
    revision: cart.revision,
    ownerSub: cart.ownerSub,
    lines: Object.freeze(cart.lines.map((line): CartLine => Object.freeze({
      productId: line.productId, name: line.name, quantity: line.quantity, price: copyPrice(line.price),
    }))),
  });
}

function sameComposition(left: CartState, right: CartState): boolean {
  return left.cartId === right.cartId && left.revision === right.revision;
}

function snapshotOf(cart: CartState, projection: PreviewProjection, state: PreviewState): PreviewSnapshot {
  return Object.freeze({
    ...projection,
    cartId: cart.cartId,
    cartRevision: cart.revision,
    state,
    ready: state === 'CURRENT' && projection.eligible,
  });
}

async function readProduct(products: ProductsClient, productId: CanonicalId): Promise<ProductObservation> {
  try {
    const result = await products.detail(productId);
    if (result.kind === 'not-found') return Object.freeze({ productId, kind: 'MISSING' });
    if (result.kind === 'product' && result.product.id === productId) {
      return result.product.price.eligible
        ? Object.freeze({ productId, kind: 'AVAILABLE', product: result.product })
        : Object.freeze({ productId, kind: 'INVALID_PRICE', product: result.product });
    }
  } catch {
    // The real adapter already sanitizes failures. Never expose a thrown error,
    // response body or an alternative definition of a contractual detail 404.
  }
  return Object.freeze({ productId, kind: 'READ_FAILED' });
}

/** One independent generation controller per preview instance/document. */
export function createPreview(products: ProductsClient) {
  const reads = createReadGeneration<CartState, PreviewProjection>();
  let invalidated = false;
  let last: { readonly cart: CartState; readonly projection: PreviewProjection } | null = null;

  function retainedEstimate(cart: CartState): PreviewProjection {
    return last !== null && sameComposition(last.cart, cart) ? last.projection : projectPreview(cart);
  }

  return Object.freeze({
    async refresh(cart: CartState): Promise<void> {
      const selected = copyCart(cart);
      invalidated = false;
      const ticket = reads.begin(selected);
      const ids = [...new Set(selected.lines.map((line) => line.productId))];
      // Finish every selected read, including obsolete bodies. Correctness does
      // not rely on abort succeeding, nor on an order between distinct products.
      const observations = await Promise.all(ids.map((id) => readProduct(products, id)));
      const projection = projectPreview(selected, observations);
      if (reads.complete(ticket, projection)) last = Object.freeze({ cart: selected, projection });
    },
    snapshot(cart: CartState): PreviewSnapshot {
      const current = reads.snapshot();
      if (current.kind === 'idle') {
        return snapshotOf(cart, retainedEstimate(cart), invalidated ? 'STALE' : 'UNCHECKED');
      }
      if (!sameComposition(current.selection, cart)) {
        return snapshotOf(cart, projectPreview(cart), 'STALE');
      }
      if (current.kind === 'loading') {
        return snapshotOf(cart, retainedEstimate(cart), 'REFRESHING');
      }
      const projection = current.value;
      const state: PreviewState = projection.lines.some((line) => line.condition === 'READ_FAILED') ? 'STALE'
        : projection.total === null || projection.lines.some((line) => line.condition !== 'AVAILABLE') ? 'BLOCKED'
        : 'CURRENT';
      return snapshotOf(cart, projection, state);
    },
    invalidate(): void {
      invalidated = true;
      reads.invalidate();
    },
  });
}
