import { useEffect, useId, useMemo, useState } from 'react';
import type { SubmitEvent } from 'react';
import { createProducts } from '../api/products';
import type { CatalogProduct, CatalogResult, CatalogSelection } from '../api/products';
import type { HttpClient } from '../api/http';
import { exact } from '../domain/exact';
import { createReadGeneration } from '../domain/readGeneration';
import { routeHref } from './navigation';
import type { Route } from './navigation';
import { Status } from './Status';

export interface CatalogProps {
  readonly http: HttpClient;
  /** The shell owns navigation/subscriptions and accepted cart composition. */
  readonly route: Extract<Route, { kind: 'catalog' }>;
  readonly onAdd: (product: CatalogProduct) => void;
  readonly additionsDisabled?: boolean;
}

function imageSource(image: string): string | null {
  try {
    const url = new URL(image, window.location.href);
    return (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.username === '' && url.password === '' ? url.href : null;
  } catch {
    return null;
  }
}

function ProductImage({ product }: { readonly product: CatalogProduct }) {
  const [failed, setFailed] = useState(false);
  const source = imageSource(product.image);
  return failed || source === null ? (
    <span role="img" aria-label={'Imagem indisponível de ' + product.name}>Imagem indisponível</span>
  ) : (
    <img src={source} alt={product.name} referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ display: 'block', inlineSize: '100%', maxInlineSize: '100%', blockSize: '10rem', objectFit: 'contain' }} />
  );
}

function ProductCard({ product, onAdd, additionsDisabled }: { readonly product: CatalogProduct; readonly onAdd: CatalogProps['onAdd']; readonly additionsDisabled: boolean }) {
  const titleId = useId();
  return (
    <article aria-labelledby={titleId} className="status" style={{ minInlineSize: 0, margin: 0 }}>
      <h2 id={titleId}>{product.name}</h2>
      <ProductImage key={product.image} product={product} />
      <p>Preço: {product.price.cents === null ? product.price.lexeme : exact.formatCents(product.price.cents)}</p>
      {!product.price.eligible && (
        <p role="status" aria-label={'Disponibilidade de ' + product.name}>Indisponível para compra.</p>
      )}
      <a href={routeHref({ kind: 'product', productId: product.id })}>Detalhes de {product.name}</a>
      <p><button type="button" disabled={additionsDisabled} onClick={() => onAdd(product)} style={{ minBlockSize: '44px', maxInlineSize: '100%' }}>
        Adicionar ao carrinho
      </button></p>
    </article>
  );
}

/** Public reads; the shell handles explicit additions without duplicating cart rules. */
export function Catalog({ http, route, onAdd, additionsDisabled = false }: CatalogProps) {
  const searchId = useId();
  const sizeId = useId();
  const products = useMemo(() => createProducts(http), [http]);
  const [reads] = useState(() => createReadGeneration<CatalogSelection, CatalogResult>());
  const [repeat, setRepeat] = useState(() => Symbol());
  const [draftName, setDraftName] = useState(route.name ?? '');
  const [published, setPublished] = useState<{ readonly key: string; readonly result: CatalogResult } | null>(null);
  const selection = useMemo<CatalogSelection>(() => ({
    page: route.page ?? 0,
    size: route.size ?? 12,
    ...(route.name !== undefined ? { name: route.name } : {}),
  }), [route.name, route.page, route.size]);
  const selectionKey = routeHref(route);
  const page = selection.page ?? 0;
  const size = selection.size ?? 12;

  useEffect(() => { setDraftName(route.name ?? ''); }, [route.name]);

  useEffect(() => {
    const ticket = reads.begin(selection);
    const abort = new AbortController();
    setPublished(null);
    void products.list(selection, { signal: abort.signal }).then((result) => {
      // Cancellation is an optimization. A late response must also pass the
      // independent selection ticket, including after a manual repeat/unmount.
      if (reads.complete(ticket, result)) setPublished({ key: selectionKey, result });
    });
    return () => { reads.invalidate(); abort.abort(); };
  }, [products, reads, selection, selectionKey, repeat]);

  function repeatRead(): void {
    reads.invalidate();
    setPublished(null);
    setRepeat(Symbol());
  }

  function navigate(nextPage: number, nextSize: number, name: string | undefined): void {
    const validPage = exact.parsePage(String(nextPage));
    const validSize = exact.parseSize(String(nextSize));
    if (!validPage.ok || !validSize.ok) return;
    const href = routeHref({ kind: 'catalog', page: validPage.value, size: validSize.value,
      ...(name !== undefined ? { name } : {}) });
    if (window.location.hash === href) { repeatRead(); return; }
    // Retire A immediately, before the shell observes the new fragment B.
    reads.invalidate();
    setPublished(null);
    window.location.hash = href;
  }

  function search(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    navigate(0, size, draftName); // No trim/case/accent/wildcard transformation.
  }

  // Also guard the render between new route props and effect cleanup: data for
  // the previous selection is never projected as the newly selected page.
  const result = published?.key === selectionKey ? published.result : null;
  const currentPage = result?.kind === 'page' ? result.page : null;

  return (
    <section aria-label="Catálogo de produtos">
      <form role="search" aria-label="Pesquisar produtos" onSubmit={search}
        style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '1rem', marginBlockEnd: '1.5rem' }}>
        <div style={{ flex: '1 1 14rem', minInlineSize: 0 }}>
          <label htmlFor={searchId}>Nome do produto</label>
          <input id={searchId} type="search" value={draftName} onChange={(event) => setDraftName(event.target.value)}
            style={{ display: 'block', inlineSize: '100%', minInlineSize: 0, padding: '0.6rem' }} />
        </div>
        <button type="submit" style={{ minBlockSize: '44px' }}>Buscar</button>
        <div>
          <label htmlFor={sizeId}>Produtos por página</label>
          <select id={sizeId} value={String(size)} onChange={(event) => {
            const parsed = exact.parseSize(event.target.value);
            if (parsed.ok) navigate(0, parsed.value, route.name);
          }} style={{ display: 'block', minBlockSize: '44px' }}>
            {Array.from({ length: 50 }, (_, index) => index + 1).map((value) => (
              <option key={value} value={String(value)}>{value}</option>
            ))}
          </select>
        </div>
      </form>

      {result === null ? (
        <Status kind="loading" title="Carregando produtos"><p>Aguarde a leitura do catálogo.</p></Status>
      ) : result.kind === 'failure' ? (
        <Status kind="error" title="Não foi possível carregar os produtos">
          <p>Tente a leitura novamente quando desejar.</p>
          <button type="button" onClick={repeatRead} style={{ minBlockSize: '44px' }}>Tentar novamente</button>
        </Status>
      ) : (
        <Status kind={result.page.content.length === 0 ? 'empty' : 'success'}
          title={result.page.content.length === 0 ? 'Nenhum produto nesta página' : 'Resultado da consulta'}>
          <p>{result.page.totalElements} produtos. Total de páginas: {result.page.totalPages}.</p>
          <p>Página solicitada: {result.page.page + 1}.</p>
        </Status>
      )}

      <ul aria-label="Produtos" style={{ listStyle: 'none', padding: 0, margin: '0 0 1.5rem',
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 15rem), 1fr))', gap: '1rem' }}>
        {currentPage?.content.map((product, index) => (
          <li key={product.id + ':' + index} style={{ minInlineSize: 0 }}><ProductCard product={product} onAdd={onAdd} additionsDisabled={additionsDisabled} /></li>
        ))}
      </ul>
      <nav aria-label="Paginação do catálogo" style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
        <button type="button" disabled={page === 0} onClick={() => navigate(page - 1, size, route.name)}
          style={{ minBlockSize: '44px' }}>Página anterior</button>
        <button type="button" disabled={currentPage === null || page + 1 >= currentPage.totalPages}
          onClick={() => navigate(page + 1, size, route.name)} style={{ minBlockSize: '44px' }}>Próxima página</button>
      </nav>
    </section>
  );
}
