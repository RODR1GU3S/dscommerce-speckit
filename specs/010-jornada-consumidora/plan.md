# Implementation Plan: Jornada consumidora com carrinho e confirmação de pedido

**Branch**: `010-jornada-consumidora` | **Date**: 2026-10-30 | **Spec**: [spec.md](spec.md)

**Input**: Especificação aprovada em `be0fa95d8a033c96ba9b2ccd55e0e69d1a21a2a9`: seis histórias, 56 cenários, 32 requisitos e oito critérios. [Checklist](checklists/requirements.md), FR-014/018 e US4.10–12 preservados.

## Summary

Aplicação consumidora com catálogo público, detalhes, carrinho por aba, login e confirmação pelas APIs existentes. React/TypeScript organiza a apresentação; regras puras coordenam carrinho, titular e tentativas. Vite fornece build e proxy local. Java/Spring continua autoridade de identidade, autorização, preços, transações e pedidos. Nenhum endpoint, DTO, entidade JPA, serviço, repositório ou contrato histórico precisa mudar.

Carrinho e registros temporários de tentativa usam `sessionStorage`; Bearer e senha não são persistidos. Snapshot imutável é registrado antes do POST, sem retry automático. Recarga sem resultado observável produz incerteza. Uma resposta afeta apenas sua tentativa, nunca outro titular/carrinho posterior. IDs e dinheiro atravessam JSON sem perda numérica.

Este é desenho para implementação futura. Não declara PASS funcional, instalação, build, testes ou integração executados.

## Technical Context

**Language/Version**: TypeScript 7.0.2 no consumidor; Java 21/Spring Boot 3.3.4 existentes no backend, sem atualização neste recorte.

**Primary Dependencies**: React/React DOM 19.3.1, Vite 8.3.5, plugin React 6.1.2 e `lossless-json` 4.3.3. Node 24.22.1 LTS, npm distribuído com ele, futuro lockfile próprio e `npm ci`. [Pesquisa, fontes e compatibilidade declarada](research.md). Sem framework servidor, Redux, query client, roteador adicional ou biblioteca monetária como premissa.

**Storage**: Envelope versionado em `sessionStorage`, sem token/senha. IDs textuais exatos e centavos `BigInt`; sessão serializa strings. Backend H2/JPA preservado; nenhuma tabela/migração nova.

**Testing**: Vitest 5.0.5 para regras/estados/integração de adaptadores; Playwright 1.64.1 para navegador controlado e, separadamente, backend real. UI pode ser exercitada em navegador real sem DOM simulado. `tsc --noEmit` independente do build Vite; regressão Java pelo Wrapper Maven 3.9.16. Procedimentos futuros, sem execução nesta etapa.

**Target Platform**: Chromium, Firefox e WebKit suportados pelo Playwright; viewport estreito/largo. Windows suportado pela ferramenta e Ubuntu 24.04 geram evidências distintas. Emulação não comprova dispositivos móveis físicos. Execução local em loopback, mesma origem por proxy; contexto API raiz ou `/api` explícito.

**Project Type**: SPA em `frontend/`, sem mover/renomear backend. Navegação por fragmento; bases independentes de assets/API. Implantação não é entrega da feature.

**Performance Goals**: Não há SLA/carga aprovado; validar resultados finitos SC-001–008 sem inventar tempo ou contagem de testes.

**Constraints**: Sem ampliação de APIs, CORS/segurança alterados, retry de POST, idempotência, persistência duradoura, sincronização, estoque, frete, cobrança, administração, cadastro em tela ou histórico completo. Prévia não congela preço. Restauração extraordinária/duplicação de aba mantém limites da spec.

**Scale/Scope**: Todas as seis histórias P1 / 56 cenários. Uma tentativa ativa de interface por carrinho/aba; após incerteza o servidor pode continuar processando. Sem garantia de exclusão remota global ou novo teto comercial de linhas/quantidades.

## Constitution Check

Fonte: [constituição1.0.0](../../.specify/memory/constitution.md). Avaliação de desenho antes da pesquisa e após Fase 1; não substitui revisão futura de código/testes.

| Gate | Antes da pesquisa | Após desenho / estratégia |
| --- | --- | --- |
| I — Java/Spring backend principal | Interface consome backend entregue | Compatível no desenho: React não substitui serviços Java; regressões e jornadas reais verificarão fronteira |
| II — Controller/Service/Repository | Sem mudança de camadas | Regras locais são de UX/carrinho; comércio/transações continuam nos serviços |
| III — DTOs/contratos | Reutilizar 001–009 com precedência | Adaptadores validam DTOs; documentos de consumo não redefinem OpenAPI nem expõem entidades |
| IV — JPA/validação de entrada | Sem persistência/entrada backend nova | Validação local auxilia UX, sem substituir Bean Validation/guards; IV005 continua EXCEÇÃO DOCUMENTADA, sem PASS estrito |
| V — Erros centralizados/REST | Sem nova rota/advice de backend | Recusas utilizáveis e incerteza distintas;500/timeout não provam rollback |
| Governança/evidências | Spec/checklist documentais aprovados | Matriz individual dos 56 cenários e procedimentos futuros, sem PASS funcional |

Nenhuma nova violação constitucional identificada. [IV005](../005-manter-produtos/plan.md#gate-iv--achado-exceção-e-acompanhamento) não é estendida nem regularizada. D009-01 permanece vigente. Windows/H2 e Ubuntu/H2 não comprovam PostgreSQL, produção, crash recovery ou commit indeterminado.

## Project Structure

### Documentation (this feature)

```text
specs/010-jornada-consumidora/
├── spec.md                         # aprovado; preservado
├── checklists/requirements.md      # aprovado; preservado
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── README.md
    ├── api-consumption.md
    ├── consumer-behavior.md
    └── validation-matrix.md
```

Não se gera `tasks.md` nesta etapa.

### Source Code (repository root)

Estrutura proposta para implementação posterior; não criada neste planejamento:

```text
pom.xml, .mvn/, mvnw.cmd, mvnw     # backend/build preservados
src/main/                         # produção Java preservada
src/test/                         # regressões; futuro suporte E2E apenas de teste
frontend/
├── package.json, package-lock.json
├── index.html, tsconfig.json, vite.config.ts
├── src/
│   ├── domain/                    # carrinho, codecs, titular e reducer puro
│   ├── api/                       # HTTP/DTO, sem retry de POST
│   ├── session/                   # envelope por aba/hidratação
│   └── ui/                        # componentes, navegação e foco
└── tests/
    ├── unit/
    ├── integration/
    ├── browser-controlled/
    └── browser-real/
```

**Structure Decision**: Consumidor isolado, sem npm no ciclo Maven. Reducer e efeitos explícitos separam regra, transporte e renderização. Hash routes evitam disputar `/products`/`/orders`. Suporte futuro de teste poderá provisionar fixtures existentes em banco isolado, sem endpoint novo/código de produção alterado.

## Design and validation strategy

- [Pesquisa](research.md): alternativas, fontes e decisões técnicas.
- [Modelo](data-model.md): tipos exatos, invariantes/transições e respostas tardias.
- [Comportamento](contracts/consumer-behavior.md): navegação, acessibilidade, sessão e autenticação.
- [Consumo](contracts/api-consumption.md): raiz/contexto, codecs e classificação de resultados.
- [Matriz](contracts/validation-matrix.md): 56 cenários, oráculos, FR/SC e camadas.
- [Quickstart](quickstart.md): procedimentos futuros, exits e preservação de evidências.

Implementação futura produzirá lockfile/scripts/suporte descritos antes de executar quickstart. CI futura mantém regressão Maven e acrescenta jobs do consumidor: instalação reproduzível, typecheck/build, regras/integração, navegador controlado e backend real. Relatórios separados; nenhuma CI é editada/executada agora. Retry de testes de compra também0, evitando pedidos repetidos implicitamente.

Consulta própria é apoio opcional, sem histórico completo ou correlação conclusiva. Não criar tela auxiliar de reconciliação neste desenho. Limites dessa consulta permanecem na matriz de testes.

## Complexity Tracking

Nenhuma nova violação a justificar. Snapshot/registro de tentativa e codec exato decorrem da especificação. IV005 permanece no artefato histórico, sem regularização presumida.

## Planning outcome and limits

Não resta dúvida material de negócio ou impedimento contratual identificado. Compatibilidade externa é declarada pelos projetos consultados, sem instalação/comprovação binária. Limites do navegador e falhas de preservação são explícitos: armazenamento necessário indisponível bloqueia envio.

Hospedagem/proxy de produção exigem trabalho autorizado posterior. Este fluxo termina na Fase 1. Spec/checklist, fontes, contratos, D009-01, IV005, evidências, main e seleção 010 permanecem preservados.
