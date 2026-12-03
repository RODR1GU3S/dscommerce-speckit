# Research — Feature 010

**Data**: 2026-10-30. Pesquisa somente leitura em três frentes: ferramentas de interface; estado/autenticação; APIs/precisão. Sem instalação ou testes. Decisões técnicas abaixo realizam políticas aprovadas; não são atribuídas ao PDF.

## R1 — Interface e organização

**Decisão**: React/React DOM + TypeScript, SPA em `frontend/`, Vite para desenvolvimento/build; navegação por fragmento e reducer puro separado dos efeitos. Java/Spring e Maven preservados.

**Justificativa**: Carrinho, titular, recarga, composição congelada e retorno tardio exigem coordenar telas com estado comum. Renderização declarativa reduz coordenação manual de DOM/foco. Não se exige SSR ou servidor alternativo.

**Alternativas**: Vanilla TypeScript/Vite é viável e reduz runtime, mas demanda coordenação manual adicional. Framework completo com SSR acrescenta servidor/convenções sem requisito. React com reducer basta; sem Redux/query client/router/biblioteca visual como premissa. POST é ação explícita, nunca efeito de montagem ou restauração.

Fonte: [React: aplicação do zero](https://react.dev/learn/build-a-react-app-from-scratch).

## R2 — Versões e compatibilidade

Baseline consultado em 30/10/2026. Implementação deverá registrar lockfile e versões instaladas; isto comprova apenas compatibilidade declarada, não execução conjunta.

| Componente | Versão proposta | Fonte primária / compatibilidade |
| --- | --- | --- |
| Node | 24.22.1 LTS | [Release](https://nodejs.org/en/blog/release/v24.22.1/) |
| React/React DOM | 19.3.1 | [React](https://registry.npmjs.org/react/19.3.1), [DOM](https://registry.npmjs.org/react-dom/19.3.1); peer React `^19.3.1` |
| TypeScript | 7.0.2 | [Pacote](https://registry.npmjs.org/typescript/7.0.2), [anúncio7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) |
| Vite | 8.3.5 | [Pacote](https://registry.npmjs.org/vite/8.3.5); Node `^20.19.0 \|\| >=22.12.0` |
| @vitejs/plugin-react | 6.1.2 | [Pacote](https://registry.npmjs.org/@vitejs/plugin-react/6.1.2); Vite `^8.0.0` |
| Vitest | 5.0.5 | [Pacote](https://registry.npmjs.org/vitest/5.0.5); Node `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0`, Vite `^6.4.0 \|\| ^7.0.0 \|\| ^8.0.0` |
| @playwright/test | 1.64.1 | [Pacote](https://registry.npmjs.org/@playwright/test/1.64.1); Node≥20, linha 24 suportada |
| lossless-json | 4.3.3 | [Pacote publicado](https://registry.npmjs.org/lossless-json/4.3.3), [projeto](https://github.com/josdejong/lossless-json); ESM/tipos/browser, MIT |

Leitura HTTP do metadado publicado de `lossless-json` confirmou nome/versão/licença; não se depende apenas do `main` como prova de release. Npm será o distribuído com Node escolhido, com `npm --version` registrado antes do futuro `npm ci`. Tipos React compatíveis e dependências transitivas serão fixados pelo lockfile futuro.

**Decisão**: `tsc --noEmit` separado de Vite. [Vite não executa typecheck](https://vite.dev/guide/features.html). TypeScript 7 altera API programática: usar CLI independente, sem ferramenta dependente dessa API como premissa.

## R3 — API, raiz e contexto

**Decisão**: Mesma origem por proxy Vite, loopback e porta fixa. API context vazio ou `/api` explícito; target só a origem Java. Allowlist dos caminhos existentes preserva contexto sem rewrite. Configurar proxy de dev e preview separadamente; preview valida build local, não hospedagem produtiva.

**Alternativas**: Cross-origin exige CORS novo; servir assets via Spring acopla builds sem necessidade. Hash routes evitam colisão com `/products`/`/orders` e fallback HTML sobre erro de API. Não inferir contexto por 404 nem alternar destino após falha de POST.

Fontes: [Vite server/proxy](https://vite.dev/config/server-options), [preview](https://vite.dev/config/preview-options), [SecurityConfig](../../src/main/java/com/devsuperior/dscommerce/config/SecurityConfig.java), [propriedades atuais](../../src/main/resources/application.properties). Sem mudança de CORS/CSRF/guards/defaults de produção.

## R4 — Sessão por aba

**Decisão**: Envelope versionado único em `sessionStorage`, integralmente validado na hidratação. Persistir estado exigido e snapshot/intenção antes da rede. Falha de armazenamento necessário bloqueia confirmação; não degradar para memória silenciosamente. Sem armazenamento duradouro, service worker ou sincronização.

**Justificativa e limites**: Preserva recarga por sessão da aba; `opener` pode copiar estado e o navegador pode restaurá-lo. Links abertos pela UI usam `noopener`; testes usam abas independentes. `beforeunload` não controla apagamento/persistência essencial. Duplicação e restauração extraordinária já estão delimitadas na spec. Não há detecção infalível de fechamento versus restauração do ambiente.

**Alternativas**: Memória perde recarga; `localStorage`/IndexedDB/backend de carrinho excedem duração/isolamento. Protocolo entre abas acrescenta sincronização. Proteção por titular é de aplicação, sem promessa contra DevTools/perfil local/scripts comprometidos da origem.

Fontes: [sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage), [HTML Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html), [beforeunload](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event), [OWASP HTML5](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html).

## R5 — Autenticação e titular

**Decisão**: Bearer só em memória; senha só no formulário/transporte transitório, eliminada após uso. Reload pede login, preservando vínculo/itens. Ler `sub` textual e `exp` do JWT recebido do login confiável para vínculo/UX; jamais por nome. Decodificar não verifica assinatura nem autoriza. Backend verifica assinatura/tempo/conta/roles atuais. Segredo HS256 nunca vai ao consumidor.

Não há refresh ou `/me` a inventar. Token não fornece roles suficientes para garantir permissão atual; guards do POST são autoridade. Não exigir consulta de histórico para autenticar. 401 invalida autenticação para confirmar; 403 é recusa sem apagar carrinho/repetir POST. Login candidato de B fica em memória separado até aviso/descarte aceito; falha/cancelamento preserva A. Mesmo `sub` após expiração preserva vínculo. Primeiro item já autenticado vincula imediatamente, inclusive após compra.

**Alternativas**: Persistir token aumenta exposição sem necessidade. Cookie HttpOnly exige backend novo. Verificar HS256 no navegador exporia segredo. Não enviar tokens a imagens/URLs arbitrárias; nem senha/token em URLs, logs, relatórios, sessão ou evidências. Não despejar respostas/erros completos. Preservar nome exato/senha original e domínio aditivo 009, sem trim ou restrição retroativa 003.

Fontes: [RFC7519](https://www.rfc-editor.org/rfc/rfc7519.html), [JwtTokenService](../../src/main/java/com/devsuperior/dscommerce/services/JwtTokenService.java), [conversor](../../src/main/java/com/devsuperior/dscommerce/security/OrderJwtAuthenticationConverter.java), [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

**Correção do P2 de entrada exata**: a captura de `clipboardData` não recupera NUL perdido anteriormente. [CF_UNICODETEXT](https://learn.microsoft.com/en-us/windows/win32/dataxchg/standard-clipboard-formats) termina no NUL e [Chromium ReadTextInternal/TrimAfterNull](https://chromium.googlesource.com/chromium/src/+/main/ui/base/clipboard/clipboard_win.cc) corta a leitura nesse ponto. O [campo HTML de senha](https://html.spec.whatwg.org/multipage/input.html#password-state-(type=password)) também sanitiza CR/LF. Não declarar essa combinação suficiente para D009-01.

**Decisão**: manter campo comum literal e acrescentar modo explícito, separado e mascarado de representação JSON ASCII, com string entre aspas, gramática integral e uma única decodificação. Permite digitar NUL como escape sem clipboard contendo NUL; senha real e sequência literal de barra/u/zeros permanecem diferentes. Fonte de gramática: [RFC8259 §7/§8.2](https://www.rfc-editor.org/rfc/rfc8259.html#section-7); mecanismos de string: [ECMAScript JSON.parse](https://tc39.es/ecma262/multipage/structured-data.html#sec-json.parse) e [QuoteJSONString](https://tc39.es/ecma262/multipage/structured-data.html#sec-quotejsonstring). A restrição ASCII é da representação alternativa; não restringe a senha resultante nem o campo comum. Não adicionar validação Unicode ou limites12/64 ao domínio histórico A.

**Alternativas**: apenas interceptar paste não recupera truncamento; editor de caracteres de controle próprio tem maior complexidade; importação de arquivo exigiria fluxo adicional de manuseio de segredo e não é necessária. String JSON permite parser padrão sem executar código. Não aplicar escapes automaticamente, conversão recursiva, trim, normalização ou truncamento. Representação é segredo, só em memória e nunca em evidência. Regras completas em [consumo](contracts/api-consumption.md#entrada-alternativa-de-senha).

**Limites e provas futuras**: o modo alternativo não corrige texto já alterado no campo comum e exige entrada correta da representação. Planejar regra/integração, evento sintético, clipboard nativo real e login/backend real como evidências distintas. A prova nativa depende de SO/formato/browser e sessão gráfica, podendo exigir execução manual; ausência dessa prova permanece pendente, sem substituí-la por paste sintético. Nada foi executado funcionalmente nesta correção.

## R6 — Precisão

**Decisão**: Corpo lido como texto e parseado por `lossless-json` antes de `Number`. IDs Long/totais Long viram strings canônicas, validadas com `BigInt`. Quantidades só viram `Number` depois de inteiro 1..2147483647. Dinheiro em centavos `BigInt`; strings na sessão/confirmação.

Catálogo tem preço número JSON: ler léxico com `LosslessNumber.toString()`, nunca coerção `valueOf`, e converter decimal/expoente válido exatamente. Confirmação tem strings com duas casas até 99999999999999999.99. Sem arredondamento. Serializer lossless envia IDs como tokens inteiros: strings e `1.0` não satisfazem deserializer 004. Não criar teto `MAX_SAFE_INTEGER`.

**Alternativas**: `response.json()` perde precisão antes da correção. Reviver nativo com `context.source` depende de compatibilidade específica. Parser JSON próprio aumenta risco; biblioteca decimal ampla é dispensável para centavos. `BigInt` sozinho não resolve parse/stringify nativo.

Fontes: [lossless-json](https://github.com/josdejong/lossless-json), [JSON.parse](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse), [BigInt](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt), [JSON004](../../src/main/java/com/devsuperior/dscommerce/config/OrderRequestJsonConfig.java), [fronteiras 004](../004-registrar-pedido/contracts/README.md).

## R7 — Tentativa e incerteza

**Decisão**: Coordenador/reducer, snapshot imutável, uma tentativa ativa por aba, registro antes da rede. Identificador local nunca é enviado como idempotência. Registro separado do carrinho descartável. Timeout de observação de 30s é decisão operacional, não SLA/cancelamento remoto. O timer classifica incerteza sem abortar a chamada por padrão; seu callback tardio permanece sujeito aos guards. Abort/interrupção efetivos também são incerteza. Após incerteza servidor pode continuar processando.

201 exige schema/owner/composição/aritmética válidos. Recusa contratada utilizável preserva itens. Transporte, 500, corpo ilegível/mismatch e recarga sem resultado são incertos. Vincular resposta pelo handle local: attemptId/owner/cartRevision/authEpoch. Consulta própria não correlaciona. Novo envio incerto exige aviso/ação nova e condições atuais; novo sucesso não apaga incerteza anterior.

**Alternativas**: Retry/interceptor, dedução por itens/consulta vazia, compensação e idempotência inventada violam 004/spec. Abort não é rollback. Nenhuma garantia de exclusão remota depois do timeout é possível pelos contratos atuais.

Fontes: [Fetch](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch), [AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController), [004](../004-registrar-pedido/contracts/orders-openapi.yaml), [008](../008-registrar-pagamento/contracts/own-orders-openapi.yaml).

## R8 — UI, acessibilidade e testes

**Decisão**: HTML semântico/CSS responsivo, teclado/foco/rótulos/status e erros associados. Objetivo técnico WCAG 2.2 AA para o recorte, sem certificação presumida. Leituras distinguem carregando/vazio/404/falha e ignoram respostas obsoletas.

Vitest para domínio/adaptadores; Playwright controlado para UI/falhas e suíte real separada. Retries 0 inclusive jornadas de compra. Não capturar HAR, traces, storageState, vídeo ou screenshots com credenciais reais. Dados controlados sintéticos; evidência real sanitizada. Não fixar quantidades executadas antes de autoria/descoberta.

Fontes: [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [Vitest](https://vitest.dev/guide/), [rede Playwright](https://playwright.dev/docs/network), [reporters](https://playwright.dev/docs/test-reporters), [requisitos](https://playwright.dev/docs/intro). Emulação não equivale a dispositivos físicos; Windows suportado e Ubuntu são evidências distintas.

## R9 — Backend real e CI

**Decisão**: H2 descartável por execução; contas A/B/ADMIN-only e produtos conhecidos provisionados por suporte exclusivamente de teste, reutilizando fixtures existentes. Launcher futuro com classpath de teste e imports explícitos; não ativar em massa configurações de falhas. Login/POST reais, sem token fabricado como substituto. Nenhum endpoint de teste novo.

Expiração/revogação podem ser preparadas com TTL/banco isolados, sem mudar defaults. Transporte de teste pode suprimir resposta depois do commit; observação do banco comprova aquele cenário do harness, não cria correlação conclusiva no consumidor.

O emissor JWT atual usa `Instant.now()`. Reutilizar a fixture sem importar o relógio fixo de 2030 de `OrderTestConfig`: jornadas reais devem manter relógio de segurança compatível com o emissor. Expiração real usa TTL curta no processo isolado e espera limitada verificada; relógio falso de UX pertence à suíte controlada.

CI futura: regressão Maven preservada, jobs próprios do consumidor Ubuntu 24.04/Node fixado/`npm ci`, navegador e relatórios por SHA/evento. Nenhuma CI alterada agora. Contagens 7330/sucesso 009 são históricos, não aprovação010.

Fontes: [fixture](../../src/test/java/com/devsuperior/dscommerce/fixtures/OrderTestFixture.java), [configuração explícita](../../src/test/java/com/devsuperior/dscommerce/config/OrderTestConfig.java), [Maven run/test-run](https://docs.spring.io/spring-boot/3.3/maven-plugin/run.html), [CI atual](../../.github/workflows/ci.yml). Docs 3.3 podem exibir patch posterior ao 3.3.4 fixado; confirmar parâmetros no plugin efetivo durante implementação, sem atualizar backend.

## Conclusão da pesquisa

Escolhas técnicas resolvidas, sem dúvida material de negócio/impedimento contratual identificado. Limites de restauração, armazenamento bloqueado, claims sem prova local de assinatura e correlação remota impossível são explícitos. [Fontes da spec](spec.md#fontes-requisitos-do-pdf-páginas-e-limites): catálogoPDFp5–6, login/carrinhop7–8, pedido p8; cópia anotada não é byte a byte a fonte histórica009. Políticas do projeto não são atribuídas ao PDF.

D009-01 e IV005 preservados. Windows/H2 e Ubuntu/H2 distintos; PostgreSQL, produção, crash recovery e commit indeterminado fora da comprovação.
