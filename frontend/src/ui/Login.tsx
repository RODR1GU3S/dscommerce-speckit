import { useEffect, useId, useRef, useState } from 'react';
import { createPasswordEntry } from '../domain/passwordEntry';
import type { PasswordEntry } from '../domain/passwordEntry';

export interface LoginProps {
  readonly onSubmit: (input: { readonly name: string; readonly entry: PasswordEntry }, trigger: HTMLButtonElement) => Promise<string | null>;
  readonly onLeave: () => void;
  readonly onCancel: () => void;
}

/** Secrets stay in the transient entry and native masked input, never value attributes. */
export function Login({ onSubmit, onLeave, onCancel }: LoginProps) {
  const [entry] = useState(createPasswordEntry);
  const [mode, setMode] = useState(entry.snapshot().mode);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const name = useRef<HTMLInputElement>(null);
  const secret = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const active = useRef(false);
  const deferredInput = useRef<string | null>(null);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  const id = useId();
  const instructions = id + '-instructions', errorId = id + '-error';

  useEffect(() => {
    active.current = true;
    const field = secret.current, nameField = name.current;
    return () => {
      active.current = false;
      deferredInput.current = null;
      entry.clear();
      if (field) field.value = '';
      if (nameField) nameField.value = '';
      leave.current();
    };
  }, [entry]);

  // CR/LF cannot live in a single-line input.value. Keep received code units in
  // PasswordEntry; equally long masked placeholders preserve selection offsets.
  const raw = () => { const s = entry.snapshot(); return s.mode === 'COMMON' ? s.literal : s.representation; };
  const display = (text: string) => text.replace(/[\r\n]/g, '\u2022');
  function insert(text: string): void {
    const field = secret.current;
    if (!field) return;
    const before = raw(), start = field.selectionStart ?? before.length, end = field.selectionEnd ?? start;
    const next = before.slice(0, start) + text + before.slice(end);
    entry.setValue(next);
    field.value = display(next);
    field.setSelectionRange(start + text.length, start + text.length);
    setError(null);
  }
  useEffect(() => {
    const field = secret.current;
    if (!field) return;
    // Native beforeinput exposes raw data before the password input sanitizes it.
    // This can preserve received data, never recover losses before the event.
    const beforeInput = (event: InputEvent) => {
      // Offsets remain exact even when adjacent received controls have identical
      // masked placeholders. Do not infer their deletion from a string diff.
      if (/[\r\n]/.test(raw()) && event.inputType.startsWith('delete')) {
        const before = raw();
        let start = field.selectionStart ?? 0, end = field.selectionEnd ?? start;
        if (start === end) {
          if (event.inputType === 'deleteContentBackward') {
            start = Math.max(0, start - 1);
            if (start > 0 && /[\uDC00-\uDFFF]/.test(before[start]!) && /[\uD800-\uDBFF]/.test(before[start - 1]!)) start--;
          } else if (event.inputType === 'deleteContentForward') {
            end = Math.min(before.length, end + 1);
            if (end < before.length && /[\uD800-\uDBFF]/.test(before[end - 1]!) && /[\uDC00-\uDFFF]/.test(before[end]!)) end++;
          }
          else return;
        }
        if (!event.cancelable) { deferredInput.current = before.slice(0, start) + before.slice(end); return; }
        event.preventDefault(); field.setSelectionRange(start, end); insert(''); return;
      }
      if (event.data === null) return;
      if (/[\r\n]/.test(raw() + event.data) || (entry.snapshot().mode === 'ESCAPED_JSON' && /[^\x20-\x7e]/.test(event.data))) {
        if (!event.cancelable) {
          // Some engines expose the original data but cannot cancel insertion.
          // Wait for native input so its boundary remains observable, then retain
          // those received code units instead of silently accepting a different value.
          const before = raw(), start = field.selectionStart ?? before.length, end = field.selectionEnd ?? start;
          deferredInput.current = before.slice(0, start) + event.data + before.slice(end);
          return;
        }
        event.preventDefault();
        insert(event.data);
        if (entry.snapshot().mode === 'ESCAPED_JSON') {
          const result = entry.read();
          if (!result.ok) setError(result.error);
        }
      }
    };
    const afterInput = () => {
      if (deferredInput.current === null) return;
      const next = deferredInput.current;
      deferredInput.current = null;
      entry.setValue(next); field.value = display(next);
      if (entry.snapshot().mode === 'ESCAPED_JSON') {
        const result = entry.read();
        if (!result.ok) setError(result.error);
      }
    };
    field.addEventListener('beforeinput', beforeInput);
    field.addEventListener('input', afterInput);
    return () => { field.removeEventListener('beforeinput', beforeInput); field.removeEventListener('input', afterInput); };
  }, [entry]);

  function clear(): void {
    deferredInput.current = null;
    entry.clear();
    if (secret.current) secret.current.value = '';
  }
  function switchMode(): void {
    clear();
    entry.switchMode(mode === 'COMMON' ? 'ESCAPED_JSON' : 'COMMON');
    setMode(entry.snapshot().mode);
    setNotice(entry.snapshot().notice);
    setError(null);
    secret.current?.focus();
  }

  return <section aria-label="Autenticação">
    <p>Use o nome e a senha da sua conta. Entrar não envia pedido; a compra exige outra ação deliberada.</p>
    <form className="login-form" onSubmit={(event) => {
      event.preventDefault();
      if (pending || !submit.current || !name.current) return;
      // Password managers can fill the native property without an input event.
      // A matching masked display still refers to the exact received raw buffer.
      if (secret.current && secret.current.value !== display(raw())) entry.setValue(secret.current.value);
      setError(null); setNotice(null); setPending(true);
      // prepareEntry consumes and clears the entry synchronously before HTTP.
      const operation = onSubmit({ name: name.current.value, entry }, submit.current);
      clear(); name.current.value = '';
      void operation.then(message => {
        if (!active.current) return;
        setPending(false); setError(message);
        if (message !== null) requestAnimationFrame(() => { if (active.current) errorRef.current?.focus(); });
      }).catch(() => {
        if (active.current) { setPending(false); setError('Não foi possível concluir a autenticação. Tente novamente.'); }
      });
    }} aria-busy={pending}>
      <label htmlFor={id + '-name'}>Nome</label>
      <input ref={name} id={id + '-name'} type="text" autoComplete="username" disabled={pending} autoCapitalize="none" spellCheck={false} />
      <label htmlFor={id + '-secret'}>{mode === 'COMMON' ? 'Senha' : 'Representação JSON ASCII da senha'}</label>
      <input ref={secret} id={id + '-secret'} type="password" autoComplete="off" disabled={pending}
        autoCapitalize="none" spellCheck={false} aria-invalid={error !== null ? true : undefined}
        aria-describedby={instructions + (error !== null ? ' ' + errorId : '')}
        onPaste={event => { event.preventDefault(); insert(event.clipboardData.getData('text/plain')); }}
        onChange={event => {
          const before = raw(), shown = display(before), next = event.currentTarget.value;
          if (shown === next) return;
          let start = 0, end = 0;
          while (start < shown.length && start < next.length && shown[start] === next[start]) start++;
          while (end < shown.length - start && end < next.length - start && shown[shown.length - 1 - end] === next[next.length - 1 - end]) end++;
          entry.setValue(before.slice(0, start) + next.slice(start, next.length - end) + before.slice(before.length - end));
          setError(null);
        }} />
      <p id={instructions} className="page-note">{mode === 'COMMON'
        ? 'Modo comum: a senha é literal; sequências com barra não são interpretadas. A colagem conserva somente o texto recebido e não recupera NUL perdido antes do evento. Para informar controles, você pode usar a representação JSON ASCII.'
        : 'Digite uma única string JSON entre aspas duplas, somente ASCII, sem espaços externos. Use escapes JSON para controles e caracteres não ASCII, como \\u0000 para NUL. A representação é decodificada uma única vez e também permanece secreta.'}</p>
      <button type="button" disabled={pending} onClick={switchMode}>{mode === 'COMMON' ? 'Usar representação JSON ASCII' : 'Usar modo comum'}</button>
      {notice !== null && <p role="status">{notice}</p>}
      {error !== null && <p ref={errorRef} id={errorId} role="alert" tabIndex={-1}>{error}</p>}
      {pending && <p role="status">Autenticando. Você pode cancelar sem descartar o carrinho.</p>}
      <div className="form-actions">
        <button ref={submit} type="submit" disabled={pending}>Entrar</button>
        <button type="button" onClick={() => { clear(); if (name.current) name.current.value = ''; onCancel(); }}>Cancelar</button>
      </div>
    </form>
  </section>;
}
