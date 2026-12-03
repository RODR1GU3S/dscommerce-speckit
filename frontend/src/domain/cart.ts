/** Pure cart composition and arithmetic. Reads/preview state belong to T022. */
import { exact } from './exact';
import type { AccountId, CanonicalId, Money, Quantity } from './types';
import type { CatalogProduct, ProductPrice } from '../api/products';

export interface CartLine {
  readonly productId: CanonicalId;
  readonly name: string;
  readonly quantity: Quantity;
  readonly price: ProductPrice;
}

export interface CartState {
  readonly cartId: string;
  readonly revision: number;
  readonly ownerSub: AccountId | null;
  readonly lines: readonly CartLine[];
}

export type CartCommand =
  | { readonly kind: 'add'; readonly product: CatalogProduct; readonly quantity: string }
  | { readonly kind: 'set-quantity'; readonly productId: string; readonly quantity: string }
  | { readonly kind: 'increment' | 'decrement' | 'remove'; readonly productId: string };

export type CartCommandResult =
  | { readonly ok: true; readonly cart: CartState }
  | { readonly ok: false; readonly cart: CartState; readonly error: string };

function rejected(cart: CartState, error: string): CartCommandResult {
  return Object.freeze({ ok: false, cart, error });
}

function accepted(cart: CartState): CartCommandResult {
  return Object.freeze({ ok: true, cart });
}

/** The caller supplies an opaque local ID; no clock, randomness or storage here. */
export function createCart(cartId: string): CartState {
  if (typeof cartId !== 'string' || cartId.length === 0) throw new TypeError('CART_ID_REQUIRED');
  return Object.freeze({ cartId, revision: 0, ownerSub: null, lines: Object.freeze([]) });
}

function changed(cart: CartState, lines: readonly CartLine[]): CartCommandResult {
  // Local revision capacity is separate from product IDs and quantity capacity.
  // Refuse exhaustion rather than wrap/reset and let stale reads match again.
  if (!Number.isSafeInteger(cart.revision) || cart.revision < 0 || cart.revision === Number.MAX_SAFE_INTEGER) {
    return rejected(cart, 'Não foi possível avançar a revisão do carrinho.');
  }
  return accepted(Object.freeze({
    cartId: cart.cartId,
    revision: cart.revision + 1,
    ownerSub: cart.ownerSub,
    lines: Object.freeze([...lines]),
  }));
}

function replaceQuantity(cart: CartState, index: number, quantity: Quantity): CartCommandResult {
  const line = cart.lines[index];
  if (line === undefined) return rejected(cart, 'O item não está no carrinho.');
  if (line.quantity === quantity) return accepted(cart);
  const lines = cart.lines.map((current, position) => position === index
    ? Object.freeze({ ...current, quantity }) : current);
  return changed(cart, lines);
}

/** Commands never read products, update observations, bind owners or send orders. */
export function commandCart(cart: CartState, command: CartCommand): CartCommandResult {
  if (command.kind === 'add') {
    const id = exact.parseId(command.product.id);
    const quantity = exact.parseQuantity(command.quantity);
    if (!id.ok) return rejected(cart, 'O identificador do produto é inválido.');
    if (!quantity.ok) return rejected(cart, 'Informe uma quantidade inteira entre 1 e 2147483647.');

    const index = cart.lines.findIndex((line) => line.productId === id.value);
    if (index !== -1) {
      const line = cart.lines[index];
      if (line === undefined) return rejected(cart, 'O item não está no carrinho.');
      const prior = exact.parseQuantity(String(line.quantity));
      if (!prior.ok) return rejected(cart, 'A quantidade anterior não é válida.');
      // Validate the complete sum before publishing any change. IDs never use Number.
      const sum = exact.parseQuantity((BigInt(prior.value) + BigInt(quantity.value)).toString());
      if (!sum.ok) return rejected(cart, 'A soma excede a capacidade de quantidade do item.');
      // A repeated addition changes quantity only. Price/name refresh is T022.
      return replaceQuantity(cart, index, sum.value);
    }

    const line: CartLine = Object.freeze({
      productId: id.value,
      name: command.product.name,
      quantity: quantity.value,
      price: Object.freeze({
        lexeme: command.product.price.lexeme,
        cents: command.product.price.cents,
        eligible: command.product.price.eligible,
      }),
    });
    // Invalid/large known prices do not erase intention or reduce a valid quantity.
    return changed(cart, [...cart.lines, line]);
  }

  const id = exact.parseId(command.productId);
  if (!id.ok) return rejected(cart, 'O identificador do produto é inválido.');
  const index = cart.lines.findIndex((line) => line.productId === id.value);
  const line = cart.lines[index];
  if (line === undefined) return rejected(cart, 'O item não está no carrinho.');

  switch (command.kind) {
    case 'remove':
      return changed(cart, cart.lines.filter((_current, position) => position !== index));
    case 'set-quantity': {
      const quantity = exact.parseQuantity(command.quantity);
      return quantity.ok ? replaceQuantity(cart, index, quantity.value)
        : rejected(cart, 'Informe uma quantidade inteira entre 1 e 2147483647.');
    }
    case 'increment':
    case 'decrement': {
      const prior = exact.parseQuantity(String(line.quantity));
      if (!prior.ok) return rejected(cart, 'A quantidade anterior não é válida.');
      const next = BigInt(prior.value) + (command.kind === 'increment' ? 1n : -1n);
      const quantity = exact.parseQuantity(next.toString());
      if (!quantity.ok) return rejected(cart, command.kind === 'decrement'
        ? 'A quantidade mínima é 1. Use Remover para retirar o item.'
        : 'A soma excede a capacidade de quantidade do item.');
      return replaceQuantity(cart, index, quantity.value);
    }
    default:
      return rejected(cart, 'O comando do carrinho é inválido.');
  }
}

/** T036: bind on inclusion with an already validated memory-only authentication.
 * No clock/JWT decoding here: Authentication supplies the current usable state.
 * Anonymous editing cannot remove an existing owner; foreign owners cannot edit.
 */
export function commandCartAsOwner(cart: CartState, command: CartCommand, authentication: {
  readonly state: string; readonly ownerSub: AccountId | null; readonly bearer: string | null;
}): CartCommandResult {
  const owner = authentication.state === 'AUTHENTICATED' && typeof authentication.bearer === 'string' && authentication.bearer.length > 0 &&
    authentication.ownerSub !== null && exact.parseId(authentication.ownerSub).ok ? authentication.ownerSub : null;
  if (owner !== null && cart.ownerSub !== null && cart.ownerSub !== owner) {
    return rejected(cart, 'A troca de titular exige confirmação do descarte do carrinho.');
  }
  const result = commandCart(cart, command);
  if (!result.ok || result.cart === cart || command.kind !== 'add' || owner === null || cart.ownerSub !== null) return result;
  // Composition already advanced its revision; binding is part of that inclusion.
  return accepted(Object.freeze({ ...result.cart, ownerSub: owner }));
}

export interface CartAmounts {
  /** One entry per input line, in the same order; unavailable is never zero. */
  readonly subtotals: readonly (Money | null)[];
  readonly total: Money | null;
}

/**
 * Arithmetic over supplied known prices only, not a current/authorized preview.
 * Does not change composition or classify/read product observations (T022).
 */
export function calculateCartAmounts(lines: readonly CartLine[]): CartAmounts {
  const subtotals = lines.map((line) => {
    if (!line.price.eligible || line.price.cents === null) return null;
    const subtotal = exact.multiplyCents(line.price.cents, line.quantity);
    return subtotal.ok ? subtotal.value : null;
  });
  // Keep every subtotal; calculate a total only for a complete set of amounts.
  const parts = subtotals.filter((subtotal): subtotal is Money => subtotal !== null);
  const sum = parts.length === subtotals.length ? exact.sumCents(parts) : null;
  return Object.freeze({ subtotals: Object.freeze(subtotals), total: sum?.ok ? sum.value : null });
}
