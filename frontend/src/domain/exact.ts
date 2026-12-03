/** Exact foundation only. HTTP/DTO adaptation and UI belong to later tasks. */
import { isLosslessNumber, parse as parseLossless, stringify as stringifyLossless } from 'lossless-json';
import { EXACT_LIMITS } from './types';
import type { CanonicalId, Cents, ExactResult, Money, MoneyText, Page, Quantity, Size, TotalElements } from './types';
export type { ExactResult } from './types';

export interface ExactFoundation {
  parseJson(source: string): ExactResult<unknown>;
  numberLexeme(value: unknown): ExactResult<string>;
  stringifyJson(value: unknown): ExactResult<string>;
  parseId(text: string): ExactResult<CanonicalId>;
  parseQuantity(text: string): ExactResult<Quantity>;
  parsePage(text: string): ExactResult<Page>;
  parseSize(text: string): ExactResult<Size>;
  parseTotalElements(text: string): ExactResult<TotalElements>;
  /** Conversion preserves signed/zero/large catalogue observations, without rounding. */
  decimalToCents(lexeme: string): ExactResult<Cents>;
  /** Positive confirmation with exactly two decimals and decimal19,2 capacity. */
  parseOrderMoney(text: string): ExactResult<Money>;
  multiplyCents(unitCents: bigint, quantity: number): ExactResult<Money>;
  sumCents(parts: readonly bigint[]): ExactResult<Money>;
  /** Signed canonical decimal, with no currency/locale or Number conversion. */
  formatCents(cents: bigint): MoneyText;
}

const JSON_NUMBER = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/;
const CANONICAL_INTEGER = /^(?:0|[1-9][0-9]*)$/;
const CONFIRMATION_MONEY = /^(0|[1-9][0-9]*)\.([0-9]{2})$/;
const invalid = (): ExactResult<never> => ({ ok: false });
const accepted = <T>(value: T): ExactResult<T> => ({ ok: true, value });

function wholeMatch(pattern: RegExp, text: string): RegExpExecArray | null {
  const match = pattern.exec(text);
  // JavaScript's $ can match before a final newline; require the entire input.
  return match?.[0] === text ? match : null;
}

/**
 * lossless-json 4.3.3 coalesces equal duplicate values before onDuplicateKey.
 * Walk only delimiters/strings of already validated JSON, with one Set per object.
 * Native JSON.parse sees key string tokens only, never a numeric JSON payload.
 */
function rejectDuplicateKeys(source: string): void {
  const containers: (Set<string> | null)[] = [];
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (character === '{') containers.push(new Set());
    else if (character === '[') containers.push(null);
    else if (character === '}' || character === ']') containers.pop();
    else if (character === '"') {
      const start = index++;
      while (index < source.length && source[index] !== '"') {
        index += source[index] === '\\' ? 2 : 1;
      }
      let next = index + 1;
      while (next < source.length && /[\x20\t\r\n]/.test(source.charAt(next))) next++;
      if (source[next] === ':') {
        const keys = containers.at(-1);
        if (!(keys instanceof Set)) throw new Error('EXACT_JSON_STRUCTURE');
        const key: unknown = JSON.parse(source.slice(start, index + 1));
        if (typeof key !== 'string' || keys.has(key)) throw new Error('EXACT_DUPLICATE_KEY');
        keys.add(key);
      }
    }
  }
}

function parseJson(source: string): ExactResult<unknown> {
  if (typeof source !== 'string') return invalid();
  try {
    const value: unknown = parseLossless(source);
    rejectDuplicateKeys(source);
    return accepted(value);
  } catch {
    // Library diagnostics may contain input: expose no original message/cause.
    return invalid();
  }
}

function numberLexeme(value: unknown): ExactResult<string> {
  try {
    if (!isLosslessNumber(value)) return invalid();
    const lexeme = value.toString();
    return typeof lexeme === 'string' && wholeMatch(JSON_NUMBER, lexeme) ? accepted(lexeme) : invalid();
  } catch {
    return invalid();
  }
}

/** Reject silent JSON omissions/coercions and native numbers with lost precision. */
function assertSerializable(value: unknown, ancestors: Set<object>): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'bigint') return;
  if (typeof value === 'number') {
    // This guards native values only. Long IDs use text/BigInt/lossless tokens,
    // and are never capped at the native Number safe-integer boundary.
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) throw new Error('EXACT_NATIVE_NUMBER');
    return;
  }
  if (isLosslessNumber(value)) {
    if (!numberLexeme(value).ok) throw new Error('EXACT_NUMBER_TOKEN');
    return;
  }
  if (typeof value !== 'object' || value === null) throw new Error('EXACT_JSON_VALUE');
  const prototype: unknown = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) throw new Error('EXACT_JSON_OBJECT');
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') throw new Error('EXACT_JSON_CALLBACK');
  if (Object.getOwnPropertySymbols(value).some((key) => Object.getOwnPropertyDescriptor(value, key)?.enumerable)) throw new Error('EXACT_JSON_SYMBOL_KEY');
  if (ancestors.has(value)) throw new Error('EXACT_JSON_CYCLE');
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !('value' in descriptor)) throw new Error('EXACT_JSON_ARRAY_ITEM');
        assertSerializable(descriptor.value, ancestors);
      }
    } else {
      for (const key of Object.keys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !('value' in descriptor)) throw new Error('EXACT_JSON_ACCESSOR');
        assertSerializable(descriptor.value, ancestors);
      }
    }
  } finally {
    ancestors.delete(value);
  }
}

function stringifyJson(value: unknown): ExactResult<string> {
  try {
    assertSerializable(value, new Set());
    // BigInt/lossless tokens become JSON numbers; ordinary strings stay strings.
    const text = stringifyLossless(value);
    return typeof text === 'string' ? accepted(text) : invalid();
  } catch {
    return invalid();
  }
}

function canonicalInteger<T extends string>(text: string, min: bigint, max: bigint): ExactResult<T> {
  if (typeof text !== 'string' || !wholeMatch(CANONICAL_INTEGER, text) || text.length > max.toString().length) return invalid();
  const integer = BigInt(text);
  return integer >= min && integer <= max ? accepted(text as T) : invalid();
}

function boundedNumber<T extends number>(text: string, min: bigint, max: bigint): ExactResult<T> {
  const result = canonicalInteger(text, min, max);
  // Called only with int32/size bounds, already validated with BigInt.
  return result.ok ? accepted(Number(result.value) as T) : invalid();
}

function parseId(text: string): ExactResult<CanonicalId> {
  return canonicalInteger<CanonicalId>(text, 1n, EXACT_LIMITS.longMax);
}
function parseQuantity(text: string): ExactResult<Quantity> {
  return boundedNumber<Quantity>(text, 1n, EXACT_LIMITS.intMax);
}
function parsePage(text: string): ExactResult<Page> {
  return boundedNumber<Page>(text, 0n, EXACT_LIMITS.intMax);
}
function parseSize(text: string): ExactResult<Size> {
  return boundedNumber<Size>(text, 1n, EXACT_LIMITS.sizeMax);
}
function parseTotalElements(text: string): ExactResult<TotalElements> {
  return canonicalInteger<TotalElements>(text, 0n, EXACT_LIMITS.longMax);
}

function decimalToCents(lexeme: string): ExactResult<Cents> {
  if (typeof lexeme !== 'string') return invalid();
  const match = wholeMatch(JSON_NUMBER, lexeme);
  if (!match || match[2] === undefined) return invalid();
  const fraction = match[3] ?? '';
  let digits = (match[2] + fraction).replace(/^0+/, '');
  if (digits.length === 0) return accepted(0n);
  try {
    // Neither exponent nor significand ever passes through Number.
    const shift = BigInt(match[4] ?? '0') - BigInt(fraction.length) + 2n;
    if (shift < 0n) {
      const remove = -shift;
      if (remove > BigInt(digits.length)) return invalid();
      // Conversion is bounded by an actual JS string's length, not its amount.
      const end = digits.length - Number(remove);
      if (/[1-9]/.test(digits.slice(end))) return invalid();
      digits = digits.slice(0, end);
      return accepted((match[1] === '-' ? -1n : 1n) * BigInt(digits));
    }
    const cents = BigInt(digits) * (10n ** shift);
    return accepted(match[1] === '-' ? -cents : cents);
  } catch {
    // Runtime resource/range failure is unavailable conversion, never rounding.
    // The original lossless token remains untouched for catalogue presentation.
    return invalid();
  }
}

function parseOrderMoney(text: string): ExactResult<Money> {
  if (typeof text !== 'string') return invalid();
  const match = wholeMatch(CONFIRMATION_MONEY, text);
  if (!match || match[1] === undefined || match[2] === undefined || match[1].length > 17) return invalid();
  const cents = BigInt(match[1]) * 100n + BigInt(match[2]);
  return cents > 0n && cents <= EXACT_LIMITS.moneyMaxCents ? accepted(cents as Money) : invalid();
}

function multiplyCents(unitCents: bigint, quantity: number): ExactResult<Money> {
  if (typeof unitCents !== 'bigint' || unitCents <= 0n || unitCents > EXACT_LIMITS.moneyMaxCents ||
      typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > Number(EXACT_LIMITS.intMax)) return invalid();
  const subtotal = unitCents * BigInt(quantity);
  return subtotal <= EXACT_LIMITS.moneyMaxCents ? accepted(subtotal as Money) : invalid();
}

function sumCents(parts: readonly bigint[]): ExactResult<Money> {
  if (!Array.isArray(parts)) return invalid();
  let total = 0n;
  for (const part of parts) {
    if (typeof part !== 'bigint' || part < 0n || part > EXACT_LIMITS.moneyMaxCents) return invalid();
    total += part;
    if (total > EXACT_LIMITS.moneyMaxCents) return invalid();
  }
  return accepted(total as Money);
}

function formatCents(cents: bigint): MoneyText {
  if (typeof cents !== 'bigint') throw new TypeError('EXACT_CENTS_TYPE');
  const magnitude = cents < 0n ? -cents : cents;
  return (cents < 0n ? '-' : '') + (magnitude / 100n).toString() + '.' + (magnitude % 100n).toString().padStart(2, '0');
}

export const exact: ExactFoundation = {
  parseJson, numberLexeme, stringifyJson, parseId, parseQuantity, parsePage, parseSize,
  parseTotalElements, decimalToCents, parseOrderMoney, multiplyCents, sumCents, formatCents,
};
