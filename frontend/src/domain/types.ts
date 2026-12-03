/** Validated domain primitives; runtime representation stays string/number/bigint. */
declare const exactType: unique symbol;
type Validated<T, Name extends string> = T & { readonly [exactType]: Name };

export type CanonicalId = Validated<string, 'CanonicalId'>;
export type AccountId = CanonicalId;
export type ProductId = CanonicalId;
export type OrderId = CanonicalId;
export type Quantity = Validated<number, 'Quantity'>;
export type Page = Validated<number, 'Page'>;
export type Size = Validated<number, 'Size'>;
export type TotalElements = Validated<string, 'TotalElements'>;
/** Catalogue observations may be signed or outside purchase capacity. */
export type Cents = bigint;
/** Nonnegative purchase cents within decimal19,2; an empty total can be zero. */
export type Money = Validated<bigint, 'Money'>;
/** Decimal text for display/session; wire confirmation validation remains explicit. */
export type MoneyText = string;

export type ExactResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false };

export const EXACT_LIMITS = Object.freeze({
  longMax: 9_223_372_036_854_775_807n,
  intMax: 2_147_483_647n,
  sizeMax: 50n,
  moneyMaxCents: 9_999_999_999_999_999_999n,
});
