/**
 * T012 authorship only, U / US1.7. No discovery or execution in this task.
 * Provider is planned for T015; this import deliberately has no replacement/mock.
 * Expected local protocol: createReadGeneration<Selection, Value>();
 * begin(selection) -> opaque ticket; complete(ticket, value); invalidate(); snapshot().
 * Snapshots are idle, loading + selection, or settled + selection + value.
 * Missing provider at a future gate is preparation-blocked, never functional RED.
 */
import { describe, expect, it } from 'vitest';
import { createReadGeneration } from '../../src/domain/readGeneration';

describe('F1-U US1.7 read selection generations', () => {
  it('G01 starts idle and publishes only the current result', () => {
    const reads = createReadGeneration<string, string>();
    expect(reads.snapshot()).toEqual({ kind: 'idle' });
    const ticket = reads.begin('catalogue-A');
    expect(reads.snapshot()).toEqual({ kind: 'loading', selection: 'catalogue-A' });
    reads.complete(ticket, 'result-A');
    expect(reads.snapshot()).toEqual({ kind: 'settled', selection: 'catalogue-A', value: 'result-A' });
  });

  it('G02 keeps B after A completes late', () => {
    const reads = createReadGeneration<string, string>();
    const a = reads.begin('filter-A');
    const b = reads.begin('filter-B');
    reads.complete(b, 'result-B');
    reads.complete(a, 'result-A');
    expect(reads.snapshot()).toEqual({ kind: 'settled', selection: 'filter-B', value: 'result-B' });
  });

  it('G03 ignores old page data while the new page is still loading', () => {
    const reads = createReadGeneration<number, string>();
    const a = reads.begin(0);
    reads.begin(1);
    reads.complete(a, 'page-zero');
    expect(reads.snapshot()).toEqual({ kind: 'loading', selection: 1 });
  });

  it('G04 cannot replace the newest of three selections with either old result', () => {
    const reads = createReadGeneration<string, string>();
    const a = reads.begin('A');
    const b = reads.begin('B');
    const c = reads.begin('C');
    reads.complete(c, 'result-C');
    reads.complete(b, 'result-B');
    reads.complete(a, 'result-A');
    expect(reads.snapshot()).toEqual({ kind: 'settled', selection: 'C', value: 'result-C' });
  });

  it('G05 invalidation prevents publication after leaving a selection', () => {
    const reads = createReadGeneration<string, string>();
    const ticket = reads.begin('detail-A');
    reads.invalidate();
    reads.complete(ticket, 'late-detail');
    expect(reads.snapshot()).toEqual({ kind: 'idle' });
  });

  it('G06 catalogue and detail have independent generations', () => {
    const catalogue = createReadGeneration<string, string>();
    const detail = createReadGeneration<string, string>();
    const listTicket = catalogue.begin('catalogue');
    const detailTicket = detail.begin('detail');
    catalogue.complete(listTicket, 'list-result');
    detail.complete(detailTicket, 'detail-result');
    expect(catalogue.snapshot()).toEqual({ kind: 'settled', selection: 'catalogue', value: 'list-result' });
    expect(detail.snapshot()).toEqual({ kind: 'settled', selection: 'detail', value: 'detail-result' });
  });

  it('G07 a deliberate repeat of the same selection retires its earlier request', () => {
    const reads = createReadGeneration<string, string>();
    const oldTicket = reads.begin('same-selection');
    const newTicket = reads.begin('same-selection');
    reads.complete(newTicket, 'new-result');
    reads.complete(oldTicket, 'old-failure');
    expect(reads.snapshot()).toEqual({ kind: 'settled', selection: 'same-selection', value: 'new-result' });
  });

  it('G08 a new document/controller cannot accept the previous instance ticket', () => {
    const previous = createReadGeneration<string, string>();
    const oldTicket = previous.begin('same-selection');
    const current = createReadGeneration<string, string>();
    current.begin('same-selection');
    current.complete(oldTicket, 'previous-document');
    expect(current.snapshot()).toEqual({ kind: 'loading', selection: 'same-selection' });
  });

  it('G09 preserves received selections, values and earlier snapshots', () => {
    const selection: Readonly<{ name: string; page: number; size: number }> = Object.freeze({ name: ' Café %_ ', page: 0, size: 2 });
    const value = Object.freeze({ ids: Object.freeze(['9007199254740993']) });
    const reads = createReadGeneration<typeof selection, typeof value>();
    const ticket = reads.begin(selection);
    reads.complete(ticket, value);
    const earlier = Object.freeze(reads.snapshot());
    reads.begin(Object.freeze({ name: 'B', page: 0, size: 2 }));
    expect(earlier).toEqual({ kind: 'settled', selection: { name: ' Café %_ ', page: 0, size: 2 }, value: { ids: ['9007199254740993'] } });
    expect(selection).toEqual({ name: ' Café %_ ', page: 0, size: 2 });
    expect(value).toEqual({ ids: ['9007199254740993'] });
  });
});
