# Data Model — Feature 010

Modelo exclusivo do consumidor. Não cria entidade JPA, tabela, migração, DTO de backend ou regra comercial nova. Fontes normativas: [spec](spec.md), [precedência](contracts/README.md) e contratos vigentes ali referenciados. O backend continua autoridade de autenticação, preços e registro.

## Tipos e representação exata

| Tipo local | Representação / validação | Fronteira |
| --- | --- | --- |
| AccountId, ProductId, OrderId | String decimal canônica positiva; validar via `BigInt` até 9223372036854775807 | API usa número JSON Long; preservar léxico antes de conversão |
| Quantity | Inteiro 1..2147483647; `Number` após validação | Entrada textual validada integralmente; sem parse parcial, fração ou truncamento |
| Page/Size | Page inteiro0..2147483647, size1..50, conforme capacidade vigente | Número JSON inteiro; não alterar defaults0/12 nem truncar paginação |
| TotalElements | String inteira não negativa na capacidade Long | Não perder precisão ao exibir totais/paginar |
| Money | Centavos `BigInt`, acompanhado de string decimal exata | Sessão usa string; sem `Number`/arredondamento |
| LocalId | Identificador opaco gerado na aba | Não é ID de pedido, não vai como chave de idempotência |
| Revision/Epoch | Contador local validado e monotônico dentro da sessão | Em nova instância de documento, geração nova evita aceitar callback antigo |

Preços de catálogo são números JSON; o codec preserva léxico, inclusive expoente decimal válido, sem `response.json()` nativo ou coerção implícita. Conversão para centavos só quando exata. Preço zero/negativo ou fora da capacidade de compra permanece legível e sinalizado; não é regularizado. Dado de resposta malformado é falha de leitura, não produto removido.

Valores da confirmação são strings positivas com duas casas e capacidade decimal19,2 até 99999999999999999.99. Validar aritmética com `BigInt`, nunca arredondar valor retornado. Preview pode evidenciar estouro monetário sem reduzir quantidades/omitir linhas; quantidade máxima não implica subtotal representável. Carrinho vazio tem total 0. Formatação monetária usa strings/centavos exatos, sem converter o montante inteiro a ponto flutuante para internacionalização.

## Entidades locais

### TabSessionEnvelope

- `schemaVersion`, `sessionId`, `revision` e estado de recuperação.
- `cart`: carrinho atual, descartável conforme política.
- `attempts`: registros temporários separados, incluindo todas as tentativas ainda incertas até terminar a sessão.
- Sem senha, Bearer, segredo JWT, request headers ou payload de login.

Uma chave de `sessionStorage` contém o envelope inteiro; mudança não é confirmada visualmente como persistida antes da escrita bem-sucedida. Validar schema, tipos, limites, owners, unicidade e referências na hidratação. Envelope inválido/incompatível/armazenamento inacessível produz impedimento de recuperação: não substituí-lo silenciosamente por vazio que permita ignorar possível envio. Ação explícita de abandonar estado local, se necessária, informa que não cancela nem comprova inexistência de pedido. Não é mecanismo de recuperação entre sessões.

### AuthenticationContext — somente memória

- `state`: ANONYMOUS, AUTHENTICATING, AUTHENTICATED, EXPIRED ou REJECTED.
- `ownerSub`: AccountId do `sub` textual retornado pelo login confiável, quando estabelecido.
- `expiresAt`: apoio local à indicação de expiração, sem substituir validação do servidor.
- `bearer`: apenas memória, nunca no envelope/URLs/diagnóstico.
- `authEpoch`: muda ao efetivar login, saída ou troca; login candidato não substitui contexto atual antes da decisão.

Nome é rótulo, não identidade. Roles atuais não são inferidas do nome nem garantidas pelo token; servidor verifica CLIENT/ADMIN. Reload elimina credencial em memória, mas mantém owner do carrinho. Carrinho vinculado não se torna anônimo por expiração ou perda de token. Renovações de mesmo owner preservam estado; outro owner exige aviso/descarte.

### PasswordEntry — somente memória

Estado transitório do formulário, separado de `TabSessionEnvelope`, Cart e OrderAttempt: modo COMMON ou ESCAPED_JSON, buffer literal ou representação, senha resultante transitória e indicação genérica de representação inválida. Modo comum é literal; o alternativo só é ativado explicitamente e segue a [gramática de consumo](contracts/api-consumption.md#entrada-alternativa-de-senha).

Na troca de modo, informar necessidade de preencher novamente e limpar ambos os buffers; sem conversão automática. No modo alternativo, validar a representação inteira e decodificar uma única vez antes da serialização normal do login. NUL real difere da sequência literal `\u0000`; nenhuma segunda interpretação depois da primeira. Não aparar, normalizar, truncar ou criar restrição de senha/Unicode retroativa.

Senha e representação são segredos, sem persistência, logs, atributos serializados ou evidências, inclusive digests. Erro de representação usa mensagem fixa sem conteúdo. Limpar referências após uso, cancelamento/troca e saída da tela; recarga mantém carrinho/owner/tentativa e não restaura esses buffers. Clipboard nativo pode perder NUL antes do evento; somente preservar a sequência recebida não prova senha original íntegra. Gramática válida não substitui a validação A/B ou a autenticação no servidor.

### ProductObservation

Dados de catálogo/detalhe: ID, nome, imagem, preço exato e, quando detalhe, descrição e categorias. Inclui origem/geração da leitura e condição observada: AVAILABLE, MISSING, INVALID_PRICE ou READ_FAILED. Ausência exige resposta 404 utilizável de detalhe; falha de rede não é MISSING. Nome é dado consultado, sem garantia histórica de venda. Leitura de legado não impõe regras administrativas atuais de escrita.

### Cart

- `cartId`, `revision`, `ownerSub|null` e coleção ordenada de linhas únicas por ProductId.
- Linha: ProductId, Quantity, nome conhecido e observação de preço/indisponibilidade; subtotal de prévia quando calculável.
- Prévia: UNCHECKED, REFRESHING, CURRENT, STALE ou BLOCKED; resultado associado à revisão exata dos itens e à geração de leitura.
- EMPTY/EDITABLE/LOCKED são projeções das linhas, do estado de recuperação e da tentativa ativa.

`cartRevision` identifica composição e vínculo: muda com inclusão, quantidade, remoção ou titular. Atualizar observação de preço/estado da leitura não muda essa revisão de composição; usa geração de leitura e revisão do envelope próprias. Assim, o preflight pode atualizar preços sem invalidar a si mesmo, mas nunca autoriza enviar composição/titular que mudaram durante a leitura.

Somar produto repetido por ID; validar soma inteira antes de mudar estado. Quantidade 1 não vira remoção implícita; remoção é comando próprio. Item removido/preço inválido permanece na coleção sinalizado. Atualizar preço não altera quantidade nem retira linha.

Primeiro item com autenticação válida estabelece owner imediatamente. Isso vale também para o carrinho novo após 201 sem sair da conta. Login de carrinho anônimo vincula itens existentes. Se existe owner A, token ausente/expirado não remove vínculo: antes de confirmar, reautenticar A ou efetivar troca com aviso/descarte. Carrinho realmente anônimo criado sem identidade permanece anônimo até login; não é inferência pela mera ausência de token em carrinho já vinculado.

### OrderAttempt

- `attemptId`, `ownerSub`, `cartId`, `cartRevision`, `authEpoch` e geração do documento que iniciou a chamada.
- Snapshot imutável: lista única de IDs/quantidades enviados, owner e rótulos de prévia usados apenas para apresentação. Nenhum preço/rótulo/owner escolhido é incluído no corpo de registro.
- Estado: PREPARED, IN_FLIGHT, CONFIRMED, REJECTED ou UNCERTAIN.
- Metadados sanitizados de observação; confirmação validada, quando existe. Não armazenar token/request bruto.

Relacionamentos: um Cart possui várias linhas; cada Attempt referencia a revisão/snapshot de um Cart e um owner. Um envelope pode preservar várias tentativas incertas, inclusive após descarte de carrinho. Somente uma tentativa tem observação ativa na aba. Não há limite comercial novo nem remoção automática de tentativa incerta para economizar espaço; falta de capacidade é impedimento explícito.

### ConfirmedOrder

Projeção dos campos efetivamente retornados: `id`, `accountId`, `createdAt`, `status`, `items[{productId,quantity,unitPrice,subtotal}]`, `total`. No POST atual status é WAITING_PAYMENT; consulta 008 também admite PAID. Preservar instante UTC e sua apresentação identificável, sem inventar campos. Pode haver rótulo de nome proveniente do consumidor, identificado como tal, nunca snapshot histórico garantido. Valores financeiros não são recalculados com catálogo posterior.

## Transições e efeitos

| Estado / evento | Próximo estado e efeito permitido |
| --- | --- |
| Carrinho editável + adicionar/alterar/remover válido | Nova revisão, persistir; prévia deve ser revalidada antes de enviar |
| Login A com carrinho anônimo | Vincular A, persistir, sem POST automático |
| Primeiro item autenticado A, inclusive pós-compra | Vincular A nessa inclusão, sem esperar outro login |
| Expiração / reload sem token | Preservar vínculo/itens/avisos; confirmação exige login |
| Login mesmo A | Restaurar continuidade, sem descarte/transferência/POST |
| Login B/saída com vínculo A | Aviso prévio; ao aceitar, descartar carrinho A e credencial anterior; conservar registro de tentativa A protegido |
| Confirmar deliberadamente | Travar coordenação/edições, autenticação atual, atualizar todos os detalhes para a mesma revisão; falha não envia |
| Prévia válida + identidade atual + escrita do snapshot/intenção concluída | PREPARED→IN_FLIGHT e uma chamada POST, sem retry |
| Resultado 201 validado | CONFIRMED na tentativa; esvaziar apenas o carrinho/revisão correspondente no contexto correto |
| Recusa contratada utilizável | REJECTED; preservar itens, desbloquear; correção/login não reenviam |
| Timeout/interrupção/500/confirmação incompatível | UNCERTAIN; preservar snapshot/owner; aviso e nova decisão para qualquer novo POST |
| Hidratar PREPARED/IN_FLIGHT sem resultado estabelecido | UNCERTAIN; nunca disparar POST como efeito da hidratação |
| Nova tentativa deliberada após incerteza | Novo attemptId e snapshot, condições atuais; registro anterior permanece |
| Resposta antiga / seleção antiga | Nunca alterar seleção/carrinho/tentativa posteriores; apenas registro original pode ser tratado no contexto permitido |

PREPARED é gravado antes da rede. Se escrita falha antes de chamar transporte, o cliente sabe que não fez aquele envio e bloqueia operação; não apaga registros anteriores. Se há recarga entre intenção persistida e observação da chamada, classificar conservadoramente como incerto, mesmo sem prova de que chegou ao servidor.

Timeout local de observação de 30s termina a tentativa ativa de interface com incerteza; não significa cessar processamento remoto. O timer não aborta a chamada por padrão; callback tardio continua vinculado ao registro original, com os guards abaixo. Abort/interrupção efetivos não são rollback. Nova tentativa deliberada pode coexistir fisicamente com processamento antigo, risco informado no aviso. Não prometer exclusão distribuída/idempotência que API não oferece.

## Preflight e snapshot

1. Capturar cartId/revision e bloquear novas confirmações/edições durante prévia/envio.
2. Exigir identidade utilizável; atualizar detalhes dos IDs sem mudar composição. Falha distingue indisponibilidade de erro de leitura.
3. Validar quantidades, linhas únicas e prévia; se contexto mudou, não enviar. Logout/troca cancela a preparação ainda não enviada; se já houve chamada, continua como tentativa original.
4. Criar cópia profunda imutável e persistir intenção/snapshot antes de invocar o transporte. Sem senha/token persistidos.
5. Criar corpo estrito com IDs inteiros numéricos exatos e quantidades. Uma chamada imperativa; nenhuma dependência de efeito React repetível.
6. Processar resultado somente no registro da chamada. Falha ao persistir resultado conhecido bloqueia novas operações e informa limite de recuperação; reload pode conservar incerteza conservadora, nunca autoriza reenvio.

Não há congelamento de preço entre passo 2 e transação Java. Confirmação usa exclusivamente os financeiros do retorno. Validação do 201 não exige que esses preços coincidam com a prévia.

## Proteção de respostas tardias e titulares

Para efeitos no carrinho/UI exigir simultaneamente attemptId conhecido, owner correto, cartId/revision correspondentes, authEpoch e geração válidas e ausência de contexto posterior substituindo-o. Validar conteúdo da resposta contra snapshot, nunca contra carrinho atual mutável.

Se mesma tentativa já ficou incerta e chega resultado utilizável, ele só pode resolver seu próprio registro. Se outra tentativa/carrinho/contexto já existe, não anunciar como resultado novo nem esvaziá-lo. Com owner diferente ativo, não apresentar detalhes/notificação financeira da conta anterior; manter informação original protegida até retorno do titular. Se não for possível validar/usar o resultado no contexto correto, registro permanece incerto. Um novo sucesso não resolve o anterior.

Durante saída/troca, snapshot A não é editado: descarta-se o carrinho A, mantendo o registro separado. Enquanto observação A continua ativa não iniciar outra tentativa na aba. Dados A não entram na projeção de B nem em mensagens/diagnósticos. Login do mesmo titular após expiração pode voltar à sua projeção sem transferência; uma resposta antiga continua sujeita aos identificadores/revisões e não limpa carrinho posterior do mesmo A.

Consulta própria não fornece attemptId nem snapshot confiável de nome e não resolve correlação: itens iguais/ausentes, outro pedido válido, nova autenticação, descarte ou fim de sessão não provam o resultado da tentativa.

## Limites de persistência e segurança

Sessão por aba e origem, recarga suportada, sem sync. `noopener` nos links abertos pela UI; não apagar em `beforeunload`. Normal encerramento da sessão elimina estado, sem cancelamento do servidor; duplicação/restore extraordinários não têm garantia conforme spec. Proteção de owner é controle de aplicação, sem criptografia contra o próprio perfil/DevTools/XSS. Bearer em memória também exige higiene de DOM/logs.

Nenhum estado local prova recuperação de crash, commit indeterminado ou operação em PostgreSQL/produção. Preservar D009-01, IV005 e distinção Windows/H2–Ubuntu/H2. [Validação futura](contracts/validation-matrix.md) cobre transições e invariantes sem declarar execução.
