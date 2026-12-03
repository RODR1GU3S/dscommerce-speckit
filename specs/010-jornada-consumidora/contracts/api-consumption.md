# Consumo das APIs existentes

Documento do consumidor, subordinado à [precedência](README.md). Não é novo OpenAPI. Todas as operações abaixo já existem; paths são relativos ao contexto servlet.

## Origem, contexto e transporte

| Configuração local | Backend | URL vista pelo navegador / proxy |
| --- | --- | --- |
| API context vazio | `http://127.0.0.1:8080/products` | `http://127.0.0.1:5173/products` |
| API context `/api` | `http://127.0.0.1:8080/api/products` com contexto servlet explicitamente ativo | `http://127.0.0.1:5173/api/products` |

Target do proxy contém apenas origem, sem `/api` acrescentado de novo. Encaminhar pathname/query intactos para rotas de produtos, login e pedidos; allowlist ancorada nos paths exatos e subpaths existentes necessários. Não encaminhar `/admin`, não inventar `/cart`, `/me`, refresh ou retry. Não remover contexto por rewrite. Nenhum fallback de asset pode converter erro de API em HTML. Configuração inválida interrompe inicialização; não descobrir base alternando chamadas.

UI em `/#/catalog`, `/#/products/{id}`, `/#/cart`, `/#/login` e `/#/confirmation/{localAttemptId}`; fragmento não vai ao servidor e nunca contém token/senha. LocalAttemptId não é ID de pedido nem correlação remota. Base de assets é independente do contexto API. Dev e preview devem ter proxy explícito; build estático sozinho não demonstra hospedagem nem CORS produtivo.

Fetch usa destino confiável fixado, `credentials: omit`, sem redirecionamento automático para outro destino (`redirect: error`). Bearer somente nas operações próprias protegidas; não em leituras públicas ou imagens. JSON/headers são os dos contratos existentes. Para POST, qualquer erro após possível envio é classificado conservadoramente; não realizar nova chamada por timeout, redirect, autenticação, erro de proxy ou troca de contexto.

## Operações utilizadas

| Operação existente | Entrada do consumidor | Resultado / cuidado |
| --- | --- | --- |
| GET `/products` | `name` opcional, `page` zero-based, `size` 1..50, defaults 0/12 | `content[{id,name,image,price}],page,size,totalElements,totalPages`; ordenação backend name/id; sem filtro novo |
| GET `/products/{id}` | ID positivo exato | `id,name,description,image,price,categories` com nomes de categorias;404 utilizável é inexistência |
| POST `/login` | JSON `{name,password}` exatos | 200 `{accessToken,tokenType}`; Bearer utilizável e identidade válida necessários; não gera POST de pedido |
| POST `/orders` | JSON `{items:[{productId,quantity}]}` estrito | 201 com confirmação validada; somente esta operação cria pedido |
| GET `/orders`, GET `/orders/{id}` — apoio opcional | Bearer do titular e parâmetros do contrato 008 | Não implementar histórico completo; leitura própria não identifica tentativa por coincidência/ausência |

Consulta de catálogo codifica query uma vez por API de URL, sem regex de busca, double decoding ou normalização de nomes armazenados. Remoção de espaços externos e comparação literal/acento/caixa são do backend 006; consumidor não deve implementar busca local divergente. Cada leitura tem chave de seleção/geração para impedir resposta A aplicada aB.

## Login e D009-01

Não usar email/fullName como login; não aparar nome/senha, alterar Unicode/caixa ou impor 12/64 às contas anteriores. A resposta é utilizável quando 200, JSON válido, tokenType Bearer, accessToken com estrutura compatível e `sub` textual positivo Long e tempos utilizáveis. Não anunciar autenticação por status isolado. Dados de apresentação não estabelecem identidade. Decodificação é apenas apoio ao vínculo; assinatura, existência e autorização continuam no servidor.

Campo comum permanece literal e mascarado: nunca interpretar escapes automaticamente. Colagem que exponha `clipboardData` pode preservar somente a sequência que o navegador efetivamente recebeu; não recupera conteúdo já truncado/normalizado pelo transporte nativo. No Windows, `CF_UNICODETEXT` termina no NUL e a leitura textual do Chromium corta nesse ponto. Essa via não é garantia de D009-01. Não reenviar ou trocar de modo automaticamente após falha de login.

### Entrada alternativa de senha

**Decisão técnica**: oferecer, além do campo comum, modo separado **Representação JSON ASCII da senha**, ativado explicitamente. Ele aceita digitação por teclado de texto ASCII; não depende de transportar NUL real pelo clipboard. Colar essa representação é opcional. O modo é exclusivo do formulário consumidor e não altera endpoint, DTO, domínio de senha ou D009-01.

A ativação tem rótulo e instrução acessíveis. Ao trocar de modo, informar que a senha deverá ser preenchida novamente, limpar ambos os buffers e não converter/reaproveitar o conteúdo anterior automaticamente. Representação e senha resultante permanecem mascaradas; não oferecer prévia decodificada. O campo comum que recebe os seis caracteres `\u0000` continua enviando esses seis caracteres literais.

Gramática completa da representação, em ABNF: uma única string JSON entre aspas duplas, sem espaço/BOM/conteúdo antes ou depois. Todo caractere não ASCII e todo controle devem ser representados por escape; não há newline literal.

```abnf
representation = DQUOTE *unit DQUOTE
unit = %x20-21 / %x23-5B / %x5D-7E / escape
escape = %x5C (%x22 / %x5C / %x2F / %x62 / %x66 / %x6E / %x72 / %x74 / (%x75 4HEXDIG))
DQUOTE = %x22
HEXDIG = %x30-39 / %x41-46 / %x61-66
```

Os escapes são os de string JSON: aspas, barra invertida, barra, backspace, form feed, LF, CR, tab e `\u` seguido de exatamente quatro hexadecimais. Validar a representação inteira conforme a gramática, sem trim; então executar uma única decodificação de string JSON, sem reviver, avaliação de código ou substituições recursivas. `JSON.parse` é destinado aqui somente à representação textual da senha; o codec lossless das respostas numéricas não muda.

Representação inválida — por exemplo, aspas ausentes, conteúdo extra, tipo JSON diferente de string, caractere literal fora do intervalo, escape desconhecido/incompleto ou hexadecimal inválido — bloqueia o login antes de chamar a API. Mostrar erro fixo associado ao campo, sem ecoar entrada ou exceção do parser. Não reinterpretar como senha comum nem enviar parcialmente. Sintaxe válida não comprova credencial válida: validação e verificação de senha continuam no backend, sem limites cadastrais retroativos.

| Modo / entrada de demonstração pública | Resultado da interpretação no consumidor |
| --- | --- |
| Comum: `\u0000` | Seis caracteres literais: barra invertida, u e quatro zeros |
| Escapado: `"\u0000"` | Uma unidade U+0000, NUL real |
| Escapado: `"\\u0000"` | Os seis caracteres literais `\u0000` |
| Escapado: `"\u005Cu0000"` | Os mesmos seis caracteres literais; não decodificar outra vez |
| Escapado: `" \u0000 "` | Espaço, NUL e espaço, sem trim |

Os exemplos são vetores de representação, não senhas de contas nem garantia de aceitação do login. Preservar exatamente as unidades UTF-16 decodificadas: pares de substitutos representam os mesmos caracteres; não normalizar Unicode, substituir, truncar ou impor validação Unicode nova ao domínio histórico A. `\uXXXX` não exige par como regra adicional do consumidor; a união A/B vigente decide a aceitação. Os riscos de interoperabilidade de substitutos isolados apontados no RFC não autorizam restringir o domínio anterior: prever sua preservação na serialização e conferência no backend, sem alegar execução.

O adaptador serializa a senha já decodificada no campo `password` do JSON normal de `POST /login`, escapando controles para transporte. A desserialização JSON já existente do servidor não é uma segunda interpretação do modo consumidor. Não enviar a representação como uma senha adicional, não usar `unescape`, percent-decoding, Base64 ou outra transformação. Aspas e barras literais continuam distinguíveis de escapes.

Buffer do campo comum, representação, senha decodificada e candidato de autenticação existem somente em memória/transporte transitório. A representação também é segredo: nenhuma persistência, URL, log, telemetry, atributo serializado, snapshot, trace/HAR, screenshot, relatório, digest ou mensagem que a contenha. Descartar referências/buffers após uso, troca/cancelamento de modo e saída da tela; não prometer apagamento físico de cópias administradas pelo runtime. Reload não restaura senha ou modo com conteúdo, mas conserva carrinho e tentativas conforme a política.

Limites: não corrigir perdas já ocorridas no campo comum ou na origem do texto; orientar o modo explícito, sem fabricar caracteres. Ele exige que a pessoa forneça a representação exata, podendo digitá-la integralmente sem clipboard. A correção deste plano é documental; a via comum, a alternativa, a serialização e a chegada ao backend exigem provas separadas previstas na [matriz](validation-matrix.md) e no [quickstart](../quickstart.md#provas-específicas-da-entrada-de-senha).

Fundamentação oficial: [RFC8259, strings e interoperabilidade](https://www.rfc-editor.org/rfc/rfc8259.html#section-7), [ECMAScript JSON.parse](https://tc39.es/ecma262/multipage/structured-data.html#sec-json.parse), [serialização de strings JSON](https://tc39.es/ecma262/multipage/structured-data.html#sec-quotejsonstring), [HTML password state](https://html.spec.whatwg.org/multipage/input.html#password-state-(type=password)), [formato nativo Windows](https://learn.microsoft.com/en-us/windows/win32/dataxchg/standard-clipboard-formats) e [ReadTextInternal/TrimAfterNull do Chromium](https://chromium.googlesource.com/chromium/src/+/main/ui/base/clipboard/clipboard_win.cc). A escolha ASCII/ativação explícita é decisão técnica do projeto, não exigência do RFC ou do PDF.

## Codec e capacidades

- Parsear texto com codec lossless; nunca corrigir IDs depois de `response.json()`. Rejeitar JSON inválido/chaves repetidas, validar campos conforme schema; não inventar resposta parcial.
- IDs 1..9223372036854775807 como strings canônicas no domínio/sessão; conversão exata para token inteiro numérico apenas no serializer da API. Strings JSON, decimais ou valores coercíveis não substituem inteiro no POST.
- Quantidade 1..2147483647, sem novo limite de linhas. Validar texto inteiro completo e soma antes de converter; não usar parse parcial ou truncar incremento.
- Catálogo: preço número JSON preservado pelo léxico. Interpretar decimal/expoente exatamente; valor legado inválido para compra continua legível, sinalizado e sem preço inventado. Falha de parsing/leitura não é prova de produto inexistente.
- Financeiros de pedido: strings exatas com duas casas, positivas e dentro de decimal19,2. Operar centavos `BigInt`, sessão em strings; sem ponto flutuante para multiplicação/soma ou formatação final.
- Preview = unitário×quantidade, total = soma, sem encargos. Atualizar todos os detalhes antes de cada envio deliberado. Falha preserva linhas e bloqueia POST. Revalidar revisão/titular após leituras; backend ainda pode ler outro preço na transação.

## Corpo e confirmação

Enviar apenas `items` com `productId` e `quantity`, uma linha por ID, na ordem do snapshot. Nenhum accountId, preço, total, status, instante, nome ou chave de idempotência. Deserializer 004 rejeita campos extras, chaves repetidas, coerções e tipos fora de capacidade; backend também continua rejeitando linhas duplicadas.

201 válido exige corpo utilizável do schema 004: ID positivo, accountId igual ao owner do snapshot, createdAt UTC válido, status WAITING_PAYMENT, itens/ordem/IDs/quantidades iguais ao enviado, unitPrice/subtotal/total exatos e aritmética coerente. Não exigir preços iguais à prévia. Não exigir `Location`, nome de produto, mensagem ou campo que o retorno não possui. Nome opcional conhecido do consumidor é rótulo de consulta, nunca snapshot histórico garantido.

Resposta só pertence à chamada cujo handle local a recebeu. O corpo correspondente não permite reaproveitá-la como confirmação de novo POST. Antes de esvaziar, aplicar guards de tentativa/owner/cartId/revision/authEpoch do [modelo](../data-model.md). Preços posteriores não recalculam confirmação.

## Classificação de resultados do registro

| Observação | Classificação local | Efeito |
| --- | --- | --- |
| 201 + schema/owner/snapshot/aritmética válidos | CONFIRMED | Apresentar retorno e limpar apenas carrinho correspondente |
| 400/401/403/404/422 com envelope contratual utilizável e categoria coerente | REJECTED | Preservar itens; pedir correção/login quando aplicável; sem reenvio |
| 500 ou erro de gateway/proxy | UNCERTAIN | Não inferir ausência/rollback; conservar tentativa |
| Timeout, abort, interrupção, redirecionamento recusado, corpo ilegível/mismatch,201 incompleto | UNCERTAIN | Sem sucesso/esvaziamento/retry |
| Reload de intenção/envio sem resultado estabelecido | UNCERTAIN | Restaurar registro, nunca POST |

Envelope de erro 004 tem `status,error,message,path`; status deve corresponder ao HTTP e path à URI externa esperada, inclusive `/api/orders`. Mensagens/categorias seguem fronteiras 004; não despejar conteúdo arbitrário de resposta no DOM/log. Resposta HTML ou categoria desconhecida não é recusa contratada só por ter número 4xx. 405/406/415 nativos sem garantia de envelope não são prova suficiente de resultado da tentativa; classificar conservadoramente quando envio pode ter ocorrido.

Timeout operacional de observação de 30s é decisão do consumidor, não prazo de backend/rollback. Abortar observação não desfaz compra. Não configurar retry em Fetch wrappers, efeitos, biblioteca, proxy de desenvolvimento ou runner de jornada. Novo POST válido deliberado pode criar outro pedido; aviso e autorização explícita não resolvem a tentativa anterior. Não enviar Idempotency-Key como promessa inexistente.

## Apoio de consulta e limites

O desenho não inclui tela auxiliar de histórico. Se leitura própria for usada no harness ou em evolução autorizada, 008 e sua titularidade prevalecem; ADMIN só consulta os próprios pedidos nessa operação. Encontrar itens iguais, não encontrar, falhar consulta ou descartar sessão não confirma correlação nem inexistência. O servidor não recebe attemptId local. Nunca apresentar recuperação conclusiva onde contrato não oferece.

Sem alteração de contratos históricos, D009-01 ou IV005. Não há evidência de PostgreSQL/produção/crash recovery/commit indeterminado neste planejamento.
