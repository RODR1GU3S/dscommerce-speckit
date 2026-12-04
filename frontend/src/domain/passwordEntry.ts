/** Transient password input only; authentication, transport and UI live elsewhere. */
export type PasswordEntryMode = 'COMMON' | 'ESCAPED_JSON';

export type PasswordEntryResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly error: string };

export interface PasswordEntrySnapshot {
  readonly mode: PasswordEntryMode;
  readonly literal: string;
  readonly representation: string;
  readonly notice: string | null;
}

export interface PasswordEntry {
  setValue(value: string): void;
  switchMode(mode: PasswordEntryMode): void;
  clear(): void;
  snapshot(): PasswordEntrySnapshot;
  read(): PasswordEntryResult;
}

const INVALID: PasswordEntryResult = Object.freeze({ ok: false, error: 'Representação JSON ASCII inválida.' });
const REFILL_NOTICE = 'Preencha a senha novamente.';
const SIMPLE_ESCAPES = new Set([0x22, 0x5c, 0x2f, 0x62, 0x66, 0x6e, 0x72, 0x74]);

function hexadecimal(code: number): boolean {
  return (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x46) || (code >= 0x61 && code <= 0x66);
}

/** Check the entire ASCII grammar without recursion, trimming or decoding. */
function representationIsValid(text: string): boolean {
  const end = text.length - 1;
  if (end < 1 || text.charCodeAt(0) !== 0x22 || text.charCodeAt(end) !== 0x22) return false;
  for (let index = 1; index < end; index++) {
    const code = text.charCodeAt(index);
    if (code === 0x5c) {
      if (++index >= end) return false;
      const escape = text.charCodeAt(index);
      if (escape === 0x75) {
        if (index + 4 >= end) return false;
        for (let digit = 1; digit <= 4; digit++) if (!hexadecimal(text.charCodeAt(index + digit))) return false;
        index += 4;
      } else if (!SIMPLE_ESCAPES.has(escape)) return false;
    } else if (code < 0x20 || code > 0x7e || code === 0x22) return false;
  }
  return true;
}

export function decodePasswordEntry(mode: PasswordEntryMode, input: unknown): PasswordEntryResult {
  if (typeof input !== 'string') return INVALID;
  if (mode === 'COMMON') return { ok: true, value: input };
  if (mode !== 'ESCAPED_JSON' || !representationIsValid(input)) return INVALID;
  try {
    // One native string decode preserves UTF-16 code units, including lone surrogates.
    const decoded: unknown = JSON.parse(input);
    return typeof decoded === 'string' ? { ok: true, value: decoded } : INVALID;
  } catch {
    // Never publish parser messages or include the supplied representation.
    return INVALID;
  }
}

export function createPasswordEntry(): PasswordEntry {
  let mode: PasswordEntryMode = 'COMMON';
  let literal = '';
  let representation = '';
  let notice: string | null = null;
  let inputIsString = true;

  function clear(): void {
    literal = '';
    representation = '';
    notice = null;
    inputIsString = true;
  }

  return Object.freeze({
    setValue(value: string): void {
      inputIsString = typeof value === 'string';
      literal = inputIsString && mode === 'COMMON' ? value : '';
      representation = inputIsString && mode === 'ESCAPED_JSON' ? value : '';
      notice = null;
    },
    switchMode(next: PasswordEntryMode): void {
      if (next !== 'COMMON' && next !== 'ESCAPED_JSON') {
        clear();
        inputIsString = false;
      } else if (next !== mode) {
        clear();
        mode = next;
        notice = REFILL_NOTICE;
      }
    },
    clear,
    snapshot(): PasswordEntrySnapshot {
      return Object.freeze({ mode, literal, representation, notice });
    },
    read(): PasswordEntryResult {
      // The decoded value is returned transiently, never retained in this controller.
      return inputIsString ? decodePasswordEntry(mode, mode === 'COMMON' ? literal : representation) : INVALID;
    },
  });
}
