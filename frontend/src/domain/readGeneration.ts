/** One controller per independent read selection; tickets never leave memory. */
export type ReadTicket = symbol;

export type ReadSnapshot<Selection, Value> =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading'; readonly selection: Selection }
  | { readonly kind: 'settled'; readonly selection: Selection; readonly value: Value };

export function createReadGeneration<Selection, Value>() {
  let current: ReadTicket | null = null;
  let state: ReadSnapshot<Selection, Value> = Object.freeze({ kind: 'idle' });

  return Object.freeze({
    begin(selection: Selection): ReadTicket {
      // Even a repeated selection gets a new identity. Symbols cannot collide
      // with another controller/document or overflow a numeric counter.
      const ticket = Symbol();
      current = ticket;
      state = Object.freeze({ kind: 'loading', selection });
      return ticket;
    },
    complete(ticket: ReadTicket, value: Value): boolean {
      if (ticket !== current || state.kind !== 'loading') return false;
      state = Object.freeze({ kind: 'settled', selection: state.selection, value });
      current = null;
      return true;
    },
    invalidate(): void {
      current = null;
      state = Object.freeze({ kind: 'idle' });
    },
    snapshot(): ReadSnapshot<Selection, Value> {
      // Replace snapshots, never mutate a previous snapshot or caller's data.
      return state;
    },
  });
}
