# Contratos de consumo — Feature 010

Estes documentos descrevem obrigações do consumidor. Não são novos contratos do backend, não adicionam endpoints e não substituem OpenAPI ou fronteiras históricas. Constituição e especificação aprovada governam o desenho; conflito com contrato vigente deve ser diagnosticado, nunca corrigido silenciosamente ampliando API.

## Precedência das fontes

| Operação | Fonte vigente | Evolução / limite |
| --- | --- | --- |
| Catálogo público e filtro | [006 OpenAPI](../../006-filtrar-catalogo-produtos/contracts/public-products-openapi.yaml) | 006 sucede o comportamento de ignorar `name` de [001](../../001-consulta-catalogo-produtos/contracts/products-openapi.yaml); paginação/DTO preservados |
| Detalhe público | [002 OpenAPI](../../002-visualizar-detalhes-produto/contracts/product-detail-openapi.yaml) | Sem novas restrições de leitura de legado |
| Login | [003 OpenAPI histórico](../../003-login-autenticacao/contracts/login-openapi.yaml), com [009/D009-01](../../009-cadastrar-cliente/spec.md#evolução-aprovada-do-login--d009-01) e [delta 009](../../009-cadastrar-cliente/contracts/customer-registration-openapi.yaml) | Domínio aditivo aprovado prevalece sobre restrição histórica isolada 003; nome exato/senha original |
| Registrar pedido | [004 OpenAPI](../../004-registrar-pedido/contracts/orders-openapi.yaml) e [fronteiras 004](../../004-registrar-pedido/contracts/README.md) | Só IDs/quantidades; cada POST válido cria novo pedido; sem idempotência |
| Consulta própria eventual | [008 OpenAPI](../../008-registrar-pagamento/contracts/own-orders-openapi.yaml) e [precedência 008](../../008-registrar-pagamento/contracts/README.md) | Sucede [007](../../007-consultar-meus-pedidos/contracts/own-orders-openapi.yaml), inclui PAID e preserva titularidade; sem correlação conclusiva |

O consumidor não usa cadastro público como tela nem operações administrativas/pagamento. Harness real futuro pode provisionar dados exclusivamente de teste; isso não amplia jornada/contrato de produção.

## Documentos da 010

- [Consumo HTTP e representações](api-consumption.md).
- [Comportamento do consumidor](consumer-behavior.md).
- [Matriz dos 56 cenários](validation-matrix.md).
- [Modelo e invariantes](../data-model.md).
- [Procedimentos de validação](../quickstart.md).

## Origem dos requisitos

PDF identificado na [spec](../spec.md#fontes-requisitos-do-pdf-páginas-e-limites): catálogo p5–6; login/carrinho p7–8; pedido p8. Duração por aba, soma de produtos, proteção na troca, classificação de incerteza e avisos de novo envio são políticas aprovadas pelo projeto, não detalhamento inventado do PDF. Capacidades, preços no registro, autorização e repetição são comportamentos herdados. React, codecs e armazenamento são decisões deste plano.

Metadados históricos Draft/planned não substituem implementação integrada. Nenhuma revisão documental aprova funcionalmente 010. D009-01 e exceção IV005 continuam preservados; evidências Windows/H2 e Ubuntu/H2 são distintas, sem comprovação de PostgreSQL/produção/crash recovery/commit indeterminado.
