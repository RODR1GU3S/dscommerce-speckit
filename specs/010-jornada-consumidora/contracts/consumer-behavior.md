# Comportamento do consumidor

Contrato de interface subordinado à [spec](../spec.md) e ao [modelo](../data-model.md). Políticas são as aprovadas; organização visual/mecanismos abaixo são decisões técnicas deste plano. Não amplia backend.

## Navegação e apresentação

| Vista por fragmento | Estados / interações |
| --- | --- |
| Catálogo | Carregando, sucesso com dados, sucesso vazio e falha separados; nome/página/tamanho existentes, sem ordenação/filtro novo |
| Detalhe | Carregando, produto, não encontrado e falha; ID independente do filtro atual; adicionar conserva contexto do carrinho |
| Carrinho | Vazio, editável, prévia desatualizada/em leitura, item sinalizado e bloqueio; remoção explícita e quantidade anterior preservada se inválida |
| Login | Nome exato/senha original, enviando/erro; sem submit de pedido ao autenticar; retorno ao carrinho exige nova confirmação deliberada |
| Confirmação | Dados válidos do retorno da tentativa do titular atual; nenhuma consulta ao catálogo reescreve valores históricos |
| Resultado incerto | Aviso persistente no contexto do titular, composição enviada e ausência de prova do resultado; nova tentativa só com aviso e decisão explícita |

Catálogo/detalhe têm requestGeneration por seleção. Ignorar resposta antiga mesmo que abort da leitura não seja eficaz. Repetir GET manualmente é permitido, mas não modifica carrinho nem transforma falha em vazio/preço 0. Alterar filtro reinicia página 0 como comportamento de controle da interface, sem alterar contrato de paginação; páginas solicitadas fora do conjunto preservam totais retornados.

Navegação/back/forward/reload nunca executa POST. URL pode guardar filtro/página/ID público no fragmento, nunca senha/token/owner privado/snapshot. Rota de confirmação referencia somente identificador local; exige projeção do titular correto e confirmação válida existente, sem fabricar resultado pela URL.

## Acessibilidade e diferentes telas

HTML semântico, título/landmarks, links e botões reais, foco visível e ordem previsível. Rótulos persistentes para busca/login/quantidade; erros associados ao campo e resumo focável quando necessário. Carregamento e sucesso/vazio usam mensagens de estado acessíveis; erros importantes são anunciados sem expor segredos. Cor não é único sinal de indisponibilidade/incerteza. Imagens têm alternativa útil; falha de imagem não elimina informação textual ou altera preço.

Aviso de descarte/novo pedido tem texto concreto, ação de cancelar e confirmação explícita; se modal, foco contido e devolvido ao acionador, com teclado. Não depender só de `window.confirm` sem testar conteúdo/foco. Bloqueios durante envio são perceptíveis também por leitor/teclado, além de botão desabilitado. Erro não desloca silenciosamente o foco ou apaga dados.

Planejar reflow a 320 CSS px, zoom 200%, telas largas, toque e teclado, contraste e alvos de interação conforme WCAG 2.2 AA aplicável. Tabela do carrinho pode virar linhas/cartões responsivos com rótulos preservados. Testes automatizados de semântica/teclado e inspeção manual de foco/zoom/leitor são evidências distintas; nenhum scanner isolado certifica conformidade. Imagens/nomes externos são tratados como dados, sem HTML arbitrário, e não recebem Bearer.

## Titularidade

1. Carrinho iniciado sem autenticação é anônimo. Ao login válido, manter linhas e vincular ao AccountId exato. Não enviar pedido nesse evento.
2. Com A autenticado, primeira inclusão já vincula A. Após 201, novo carrinho vazio e autenticação A continuam; nova primeira inclusão vincula A sem novo login (US4.10–12).
3. Expiração ou reload remove credencial utilizável, não o vínculo A. Pedir login antes de confirmar. Mesmo A preserva linhas/avisos, outra identidade exige aviso/descarte; não comparar nomes.
4. Falha/cancelamento de login candidato não descarta carrinho. Ao efetivar saída/troca, aviso prévio e descarte, sem converter carrinho A em anônimo/B. Password/Bearer são limpos da memória apropriada.
5. CLIENT ou ADMIN compra exclusivamente para si; UI não escolhe comprador nem antecipa garantia de permissão por claims. 401/403 são tratados conforme contrato sem sucesso falso.
6. Tentativa A ativa/incerta conserva owner e snapshot separados. Aviso informa que sair/descartar não desfaz envio. Nada de A aparece como dado de B; não limpar registro de incerteza por troca. Reautenticar A permite sua projeção, respeitando guards de resposta tardia.

Leitura de `sub/exp` não é validação criptográfica. Não guardar token/senha na sessão. [Consumo](api-consumption.md#entrada-alternativa-de-senha) especifica os dois modos de senha: comum literal e alternativa de representação JSON ASCII, ativada por ação explícita com rótulo/instrução acessíveis. Nunca interpretar escapes automaticamente no campo comum. Ao trocar de modo, informar que o segredo terá de ser preenchido novamente, limpar os buffers e não transferi-los automaticamente.

Ambos permanecem mascarados, sem prévia do segredo decodificado. Representação inválida bloqueia login com erro fixo associado ao campo, sem ecoar conteúdo/exceção, trocar de modo ou chamar a API automaticamente. Decodificar uma única vez; NUL e os seis caracteres literais de `\u0000` são valores distintos. Representação também é segredo: somente memória transitória, sem persistência, logs, URLs, capturas ou relatórios. Carrinho, titular, avisos e tentativa não mudam por erro ou troca do modo de entrada.

Capturar `clipboardData` antes da sanitização do campo não recupera perdas anteriores no transporte nativo. Não prometer colagem íntegra com NUL no Windows; oferecer a alternativa digitável em ASCII, sem alterar D009-01/backend. Provas nativas, sintéticas, da entrada do consumidor e da senha recebida pelo servidor são separadas no quickstart.

## Sessão e recuperação

Envelope versionado por aba; reload preserva carrinho, vínculo e tentativas. Token em memória exige login de novo. Estado vindo do armazenamento não é confiável: validação integral e impedimento explícito se inválido/inacessível, sem reiniciar silenciosamente vazio. Escrita falha bloqueia envio antes da rede.

Abas independentes não recebem ações/confirmações umas das outras. Não há canal de sincronização; links que abrem aba removem opener. Não apagar em `beforeunload`. Fechar sessão normalmente descarta estado, sem desfazer compra; browser restore/duplicação extraordinários têm limites já aprovados, não garantia infalível de apagamento/recuperação. Interface e quickstart devem explicar esses limites sem prometer isolamento contra perfil local/DevTools/XSS.

## Confirmação e recuperação de falha

Ao confirmar deliberadamente: bloquear coordenação e edição; verificar identidade/linhas, atualizar prévia, capturar cópia imutável e persistir intenção antes da rede. Apenas então uma chamada POST. Reentrada/clickduplo ou navegação não cria outra. Preflight inválido não descarta itens nem envia subconjunto. Preço definitivo pode diferir da prévia.

201 isolado não basta; schema/owner/composição/aritmética válidos são obrigatórios. Sucesso limpa só o carrinho confirmado e mostra financeiros do retorno. Nome conhecido do consumidor pode ser rótulo sem garantia histórica. Rejeição conhecida preserva intenção corrigível e não reenvia após login/correção.

Timeout/interrupção/500/corpo incompatível são incertos. Guardar snapshot/owner/avisos; recarga de envio sem resultado utilizável também. Não afirmar rollback, inexistência ou cancelamento por falha local/consulta/encerramento. Timer 30s é só limite local de observação.

Nova decisão após incerteza exibe: envio anterior pode ter criado pedido e outro POST pode criar outro. Cancelar preserva estado; aceitar ainda exige condições atuais e ação deliberada. Não confundir botão de repetir leitura com novo envio. Novo sucesso não apaga registro incerto anterior.

Resposta tardia de A ou de tentativa anterior do mesmo A nunca limpa carrinho posterior nem é apresentada como confirmação nova. Guards locais ligam resposta à tentativa correta; sem resultado utilizável no contexto correto, manter incerteza. O registro pode sobreviver ao carrinho descartado; não é histórico completo ou persistência duradoura.

## Exclusões e comprovação

Sem novas APIs, telas administrativas/cadastro/perfil/histórico completo, pagamento, estoque/frete/descontos, transições novas, sincronização, idempotência, retries ou correlação remota inventada. Consulta própria é apoio opcional, sem tela de reconciliação neste desenho e sem prova por coincidência/ausência.

Validar todos os casos na [matriz](validation-matrix.md); desenho não é aprovação funcional. D009-01 e IV005 preservados; H2 Windows e Ubuntu separados, sem PostgreSQL/produção/crash recovery/commit indeterminado comprovados.
