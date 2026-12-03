import { useEffect, useId, useMemo, useState } from 'react';
import { createProducts } from '../api/products';
import type { CatalogProduct, DetailResult, ProductDetail } from '../api/products';
import type { HttpClient } from '../api/http';
import { exact } from '../domain/exact';
import { createReadGeneration } from '../domain/readGeneration';
import type { CanonicalId } from '../domain/types';
import { routeHref } from './navigation';
import type { Route } from './navigation';
import { Status } from './Status';

export interface ProductDetailsProps {
  readonly http: HttpClient;
  readonly route: Extract<Route, { kind: 'product' }>;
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

function DetailImage({ product }: { readonly product: ProductDetail }) {
  const [failed, setFailed] = useState(false);
  const source = imageSource(product.image);
  return failed || source === null ? (
    <span role="img" aria-label={'Imagem indisponível de ' + product.name}>Imagem indisponível</span>
  ) : (
    <img src={source} alt={product.name} referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ display: 'block', inlineSize: '100%', maxInlineSize: '30rem', blockSize: '16rem', objectFit: 'contain' }} />
  );
}

/** Public detail only; the shell retains navigation, recovery gates and focus. */
export function ProductDetails({ http, route, onAdd, additionsDisabled = false }: ProductDetailsProps) {
  const titleId = useId();
  const products = useMemo(() => createProducts(http), [http]);
  const [reads] = useState(() => createReadGeneration<CanonicalId, DetailResult>());
  const [repeat, setRepeat] = useState(() => Symbol());
  const [published, setPublished] = useState<{ readonly id: CanonicalId; readonly result: DetailResult } | null>(null);
  const productId = route.productId;

  useEffect(() => {
    const ticket = reads.begin(productId);
    const abort = new AbortController();
    setPublished(null);
    void products.detail(productId, { signal: abort.signal }).then((result) => {
      // Abort is optional for correctness: only this selection's ticket may publish.
      if (reads.complete(ticket, result)) setPublished({ id: productId, result });
    });
    return () => { reads.invalidate(); abort.abort(); };
  }, [products, reads, productId, repeat]);

  function repeatRead(): void {
    reads.invalidate();
    setPublished(null);
    setRepeat(Symbol());
  }

  // Hide the former product even between receiving new props and effect cleanup.
  const result = published?.id === productId ? published.result : null;

  return (
    <section aria-label="Detalhes do produto">
      {result === null ? (
        <Status kind="loading" title="Carregando produto"><p>Aguarde a leitura dos detalhes.</p></Status>
      ) : result.kind === 'failure' ? (
        <Status kind="error" title="Não foi possível carregar o produto">
          <p>Tente a leitura novamente quando desejar.</p>
          <button type="button" onClick={repeatRead} style={{ minBlockSize: '44px' }}>Tentar novamente</button>
        </Status>
      ) : result.kind === 'not-found' ? (
        <Status kind="empty" title="Produto não encontrado">
          <p>Este produto não foi encontrado na consulta.</p>
          <button type="button" onClick={repeatRead} style={{ minBlockSize: '44px' }}>Repetir leitura</button>
        </Status>
      ) : (
        <>
          <Status kind="success" title="Leitura do produto concluída"><p>Os detalhes estão disponíveis abaixo.</p></Status>
          <article aria-labelledby={titleId} className="status" style={{ minInlineSize: 0 }}>
            <h2 id={titleId}>{result.product.name}</h2>
            <p>Identificador: {result.product.id}</p>
            <DetailImage key={result.product.id + ':' + result.product.image} product={result.product} />
            <p>Preço: {result.product.price.cents === null ? result.product.price.lexeme : exact.formatCents(result.product.price.cents)}</p>
            <p><button type="button" disabled={additionsDisabled} onClick={() => onAdd(result.product)}
              style={{ minBlockSize: '44px', maxInlineSize: '100%' }}>Adicionar ao carrinho</button></p>
            {!result.product.price.eligible && (
              <Status kind="info" title="Indisponível para compra">
                <p>O preço consultado não é válido para compra.</p>
              </Status>
            )}
            <p style={{ whiteSpace: 'pre-wrap' }}>{result.product.description}</p>
            {result.product.categories.length === 0 ? (
              <p>Sem categorias.</p>
            ) : (
              <ul aria-label="Categorias" style={{ overflowWrap: 'anywhere' }}>
                {result.product.categories.map((category) => <li key={category}>{category}</li>)}
              </ul>
            )}
          </article>
        </>
      )}
      <a href={routeHref({ kind: 'catalog' })}>Voltar ao catálogo</a>
    </section>
  );
}
