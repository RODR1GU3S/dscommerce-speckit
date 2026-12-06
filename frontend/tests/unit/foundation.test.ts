/**
 * T005 authorship only; discovery/diagnosis F0 belongs to T007 after T006.
 * Sources: data-model.md (exact types), contracts/api-consumption.md (codec),
 * contracts/validation-matrix.md (numeric complements), and inherited contract 004.
 * F0-U labels identify foundation cases, not additional US scenarios or coverage claims.
 * The T005 contract marker is never accepted as a successful validation rejection.
 */
import { describe, expect, it } from 'vitest';
import { exact } from '../../src/domain/exact';
import type { ExactResult } from '../../src/domain/exact';

function accepted<T>(result: ExactResult<T>): T {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F0_EXPECTED_VALID_RESULT');
  return result.value;
}

function rejected(result: ExactResult<unknown>): void {
  // A thrown pending/preparation error cannot accidentally satisfy this oracle.
  expect(result.ok).toBe(false);
}

describe('F0-U lossless JSON', () => {
  it.each([
    ['J01', '9007199254740993'],
    ['J02', '9223372036854775807'],
    ['J03', '99999999999999999.99'],
    ['J04', '1.2300'],
    ['J05', '1.00e+2'],
    ['J06', '123E-2'],
    ['J07', '-0'],
    ['J08', '1e400'],
  ] as const)('%s preserves the numeric lexeme before any Number conversion', (_id, lexeme) => {
    const parsed = accepted(exact.parseJson('{"value":' + lexeme + '}'));
    expect(parsed).not.toBeNull();
    expect(parsed).toBeTypeOf('object');
    const numeric = (parsed as Record<string, unknown>).value;
    expect(numeric).not.toBeTypeOf('number');
    expect(accepted(exact.numberLexeme(numeric))).toBe(lexeme);
  });

  it('J09 preserves decoded Unicode, strings, booleans, null and array structure', () => {
    const parsed = accepted(exact.parseJson('{"label":"caf\\u00e9","items":[true,null,"42"]}'));
    expect(parsed).toEqual({ label: 'café', items: [true, null, '42'] });
  });

  it('J10 distinguishes a numeric string from a JSON integer token', () => {
    const parsed = accepted(exact.parseJson('["9007199254740993",9007199254740993]')) as unknown[];
    expect(parsed[0]).toBe('9007199254740993');
    rejected(exact.numberLexeme(parsed[0]));
    expect(accepted(exact.numberLexeme(parsed[1]))).toBe('9007199254740993');
  });

  it('J11 permits the same decoded key in different objects', () => {
    const parsed = accepted(exact.parseJson('[{"id":1},{"id":2}]')) as Record<string, unknown>[];
    expect(parsed).toHaveLength(2);
    expect(accepted(exact.numberLexeme(parsed[0]?.id))).toBe('1');
    expect(accepted(exact.numberLexeme(parsed[1]?.id))).toBe('2');
  });

  it.each([
    ['D01', '{"id":1,"id":2}'],
    ['D02', '{"id":1,"id":1}'],
    ['D03', '{"id":1,"\\u0069d":2}'],
    ['D04', '{"items":[{"quantity":1,"quantity":2}]}'],
    ['D05', '{"outer":{"id":1,"id":2}}'],
  ] as const)('%s rejects duplicate decoded object keys', (_id, source) => {
    rejected(exact.parseJson(source));
  });

  it.each([
    ['B01', ''],
    ['B02', '   '],
    ['B03', '{"id":'],
    ['B04', '{"id":1} trailing'],
    ['B05', '{"id":1,}'],
    ['B06', '{id:1}'],
    ['B07', '[1,]'],
    ['B08', '{"value":NaN}'],
    ['B09', '{"value":Infinity}'],
    ['B10', '{"value":01}'],
  ] as const)('%s rejects malformed JSON rather than returning partial data', (_id, source) => {
    rejected(exact.parseJson(source));
  });
});

describe('F0-U integer wire representation', () => {
  it('W01 serializes Long IDs as exact integer tokens without quotes or decimals', () => {
    const parsed = accepted(exact.parseJson('[9007199254740993,9223372036854775807]'));
    const wire = accepted(exact.stringifyJson(parsed));
    expect(wire).toMatch(/^\s*\[\s*9007199254740993\s*,\s*9223372036854775807\s*\]\s*$/);
  });

  it('W02 preserves the distinction between a JSON string and a numeric ID on serialization', () => {
    const parsed = accepted(exact.parseJson('["9007199254740993",9007199254740993]'));
    const wire = accepted(exact.stringifyJson(parsed));
    expect(wire).toMatch(/^\s*\[\s*"9007199254740993"\s*,\s*9007199254740993\s*\]\s*$/);
  });
});

describe('F0-U canonical positive Long IDs', () => {
  it.each([
    ['I01', '1'],
    ['I02', '9007199254740991'],
    ['I03', '9007199254740992'],
    ['I04', '9007199254740993'],
    ['I05', '9223372036854775807'],
  ] as const)('%s accepts the exact ID without a MAX_SAFE_INTEGER ceiling', (_id, text) => {
    expect(accepted(exact.parseId(text))).toBe(text);
  });

  it.each([
    ['I06', '0'], ['I07', '-1'], ['I08', '9223372036854775808'],
    ['I09', '01'], ['I10', '+1'], ['I11', '1.0'], ['I12', '1e0'],
    ['I13', '1x'], ['I14', ''], ['I15', ' 1'], ['I16', '1 '],
  ] as const)('%s rejects an invalid or noncanonical ID without coercion', (_id, text) => {
    rejected(exact.parseId(text));
  });
});

describe('F0-U quantity, pagination and total count capacities', () => {
  it.each([
    ['Q01', '1', 1], ['Q02', '12', 12], ['Q03', '2147483647', 2147483647],
  ] as const)('%s accepts a complete valid quantity', (_id, text, expected) => {
    expect(accepted(exact.parseQuantity(text))).toBe(expected);
  });

  it.each([
    ['Q04', '0'], ['Q05', '-1'], ['Q06', '1.5'], ['Q07', '1x'],
    ['Q08', '1e3'], ['Q09', '2147483648'], ['Q10', ''], ['Q11', 'Infinity'],
  ] as const)('%s rejects quantity truncation, partial parsing or overflow', (_id, text) => {
    rejected(exact.parseQuantity(text));
  });

  it.each([
    ['P01', '0', 0], ['P02', '1', 1], ['P03', '2147483647', 2147483647],
  ] as const)('%s accepts a page within the existing integer capacity', (_id, text, expected) => {
    expect(accepted(exact.parsePage(text))).toBe(expected);
  });

  it.each([
    ['P04', '-1'], ['P05', '2147483648'], ['P06', '1.5'], ['P07', '1x'], ['P08', ''],
  ] as const)('%s rejects an invalid page instead of clamping or defaulting', (_id, text) => {
    rejected(exact.parsePage(text));
  });

  it.each([
    ['S01', '1', 1], ['S02', '12', 12], ['S03', '50', 50],
  ] as const)('%s accepts an existing page-size boundary', (_id, text, expected) => {
    expect(accepted(exact.parseSize(text))).toBe(expected);
  });

  it.each([
    ['S04', '0'], ['S05', '-1'], ['S06', '51'], ['S07', '1.5'], ['S08', '1x'], ['S09', ''],
  ] as const)('%s rejects page size without inventing defaults or truncation', (_id, text) => {
    rejected(exact.parseSize(text));
  });

  it.each([
    ['T01', '0'], ['T02', '2147483648'], ['T03', '9007199254740993'], ['T04', '9223372036854775807'],
  ] as const)('%s keeps a nonnegative Long total as an exact string', (_id, text) => {
    expect(accepted(exact.parseTotalElements(text))).toBe(text);
  });

  it.each([
    ['T05', '-1'], ['T06', '9223372036854775808'], ['T07', '1.5'], ['T08', '1e3'], ['T09', 'count'],
  ] as const)('%s rejects an invalid total without limiting it to int32 or safe Number', (_id, text) => {
    rejected(exact.parseTotalElements(text));
  });
});

describe('F0-U exact catalogue decimals and exponents', () => {
  it.each([
    ['C01', '1', 100n], ['C02', '0.29', 29n], ['C03', '0.30', 30n],
    ['C04', '1.2300', 123n], ['C05', '123e-2', 123n], ['C06', '1.234e1', 1234n],
    ['C07', '12e+2', 120000n], ['C08', '12E-2', 12n],
    ['C09', '0', 0n], ['C10', '-0', 0n], ['C11', '-1.25', -125n],
    ['C12', '99999999999999999.99', 9999999999999999999n],
    ['C13', '1e17', 10000000000000000000n],
  ] as const)('%s converts to exact cents without deciding purchase eligibility', (_id, lexeme, expected) => {
    expect(accepted(exact.decimalToCents(lexeme))).toBe(expected);
  });

  it.each([
    ['C14', '0.001'], ['C15', '1.005'], ['C16', '-0.005'], ['C17', '1e-3'],
  ] as const)('%s rejects fractional cents without rounding', (_id, lexeme) => {
    rejected(exact.decimalToCents(lexeme));
  });

  it.each([
    ['C18', 'NaN'], ['C19', 'Infinity'], ['C20', '1,00'], ['C21', '1.2x'],
    ['C22', '0x10'], ['C23', ''], ['C24', '+1.00'], ['C25', '01.00'],
  ] as const)('%s rejects text that is not a complete JSON numeric lexeme', (_id, lexeme) => {
    rejected(exact.decimalToCents(lexeme));
  });

  it('C26 retains the original observation when exact conversion is unavailable', () => {
    const parsed = accepted(exact.parseJson('{"price":1.005}')) as Record<string, unknown>;
    const lexeme = accepted(exact.numberLexeme(parsed.price));
    rejected(exact.decimalToCents(lexeme));
    expect(accepted(exact.numberLexeme(parsed.price))).toBe('1.005');
  });
});

describe('F0-U positive decimal19,2 confirmation strings', () => {
  it.each([
    ['M01', '0.01', 1n], ['M02', '1.00', 100n],
    ['M03', '90071992547409.93', 9007199254740993n],
    ['M04', '9007199254740993.01', 900719925474099301n],
    ['M05', '99999999999999999.99', 9999999999999999999n],
  ] as const)('%s accepts exact positive wire money within decimal19,2', (_id, text, expected) => {
    expect(accepted(exact.parseOrderMoney(text))).toBe(expected);
  });

  it.each([
    ['M06', '0.00'], ['M07', '-0.01'], ['M08', '1'], ['M09', '1.0'],
    ['M10', '1.000'], ['M11', '1e2'], ['M12', '1,00'], ['M13', '01.00'],
    ['M14', '100000000000000000.00'], ['M15', 'NaN'], ['M16', '1.005'],
  ] as const)('%s rejects invalid confirmation money rather than normalizing it', (_id, text) => {
    rejected(exact.parseOrderMoney(text));
  });
});

describe('F0-U exact arithmetic and overflow', () => {
  it.each([
    ['A01', 1000n, 2, 2000n], ['A02', 750n, 3, 2250n],
    ['A03', 1n, 2147483647, 2147483647n],
    ['A04', 9999999999999999999n, 1, 9999999999999999999n],
    ['A05', 4999999999999999999n, 2, 9999999999999999998n],
  ] as const)('%s multiplies cents and quantity without floating point', (_id, unit, quantity, expected) => {
    expect(accepted(exact.multiplyCents(unit, quantity))).toBe(expected);
  });

  it.each([
    ['A06', 5000000000000000000n, 2],
    ['A07', 9999999999999999999n, 2147483647],
    ['A08', 0n, 1], ['A09', -1n, 1],
    ['A10', 1n, 0], ['A11', 1n, -1], ['A12', 1n, 1.5], ['A13', 1n, 2147483648],
  ] as const)('%s rejects an invalid operand or unrepresentable subtotal', (_id, unit, quantity) => {
    rejected(exact.multiplyCents(unit, quantity));
  });

  it('A14 computes the empty total as zero', () => {
    expect(accepted(exact.sumCents([]))).toBe(0n);
  });

  it('A15 sums the exact preview subtotals without modifying its inputs', () => {
    const parts = Object.freeze([2000n, 2250n]);
    expect(accepted(exact.sumCents(parts))).toBe(4250n);
    expect(parts).toEqual([2000n, 2250n]);
  });

  it('A16 accepts the maximum total exactly', () => {
    expect(accepted(exact.sumCents([9999999999999999998n, 1n]))).toBe(9999999999999999999n);
  });

  it('A17 rejects total overflow instead of dropping lines or clamping', () => {
    rejected(exact.sumCents([9999999999999999999n, 1n]));
  });

  it('A18 rejects an already unrepresentable subtotal', () => {
    rejected(exact.sumCents([10000000000000000000n]));
  });

  it('A19 rejects negative purchase subtotals', () => {
    rejected(exact.sumCents([-1n]));
  });
});

describe('F0-U canonical decimal formatting without Number conversion', () => {
  it.each([
    ['F01', 0n, '0.00'], ['F02', 1n, '0.01'], ['F03', 10n, '0.10'],
    ['F04', 29n, '0.29'], ['F05', 100n, '1.00'], ['F06', 101n, '1.01'],
    ['F07', -1n, '-0.01'], ['F08', -123n, '-1.23'],
    ['F09', 9007199254740993n, '90071992547409.93'],
    ['F10', 900719925474099301n, '9007199254740993.01'],
    ['F11', 9999999999999999999n, '99999999999999999.99'],
    ['F12', 10000000000000000000n, '100000000000000000.00'],
  ] as const)('%s formats the exact cent value, including observable legacy values', (_id, cents, expected) => {
    expect(exact.formatCents(cents)).toBe(expected);
  });
});
