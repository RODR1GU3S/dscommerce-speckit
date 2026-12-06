# Feature Specification: Jornada consumidora com carrinho e confirmação de pedido

**Feature Branch**: `010-jornada-consumidora`

**Created**: 2026-10-30

**Status**: Draft

**Input**: User description: "Permitir navegar pelo catálogo, consultar detalhes, montar e revisar um carrinho anônimo, autenticar e confirmar uma compra pelas APIs existentes, apresentando o pedido criado. Aplicar as seis políticas aprovadas nesta solicitação, sem ampliar APIs ou escolher tecnologias. Gerar somente especificação e checklist."

## User Scenarios & Testing *(mandatory)*

Os cenários abaixo são critérios para validação futura, não testes executados. As seis histórias P1 compõem o recorte aprovado; a prioridade não autoriza excluir preservação de identidade, falhas ou resultado incerto. PDF, políticas aprovadas e comportamentos herdados são separados em Assumptions.

### User Story 1 - Encontrar e conhecer produtos (Priority: P1)

Como pessoa anônima, Cliente ou Admin, quero pesquisar e navegar pelo catálogo e consultar os detalhes de um produto antes de decidir adicioná-lo ao carrinho.

**Why this priority**: É a entrada pública da jornada e fornece os dados para a decisão de compra.

**Independent Test**: Navegar em um catálogo conhecido, pesquisar nomes e abrir detalhes, sem autenticar ou confirmar pedido.

**Acceptance Scenarios**:

1. **Given** catálogo com produtos, **When** acesso sem autenticação e sem alterar os controles de consulta, **Then** vejo nome, imagem e preço, 12 registros por página por padrão e ordenação por nome com identificação como desempate, conforme a consulta existente.
2. **Given** cinco correspondências em catálogo estável e tamanho de página dois, **When** percorro três páginas com o mesmo filtro, **Then** vejo 2/2/1 produtos, sem perda ou duplicação, com totais referentes às cinco correspondências.
3. **Given** nomes com caixa, acentos, espaços e caracteres como percentual e sublinhado, **When** pesquiso um trecho, **Then** o resultado segue a busca literal existente, sem distinguir caixa, com acentos e espaços internos significativos, removendo somente espaços externos; filtro ausente ou vazio equivale a nenhuma restrição.
4. **Given** catálogo vazio ou pesquisa sem correspondências, **When** a consulta termina com sucesso, **Then** reconheço a ausência de resultados e os totais zero; página além do conjunto mantém os totais existentes e aparece vazia, sem ser confundida com falha.
5. **Given** produto existente, inclusive fora do filtro atual, **When** consulto seus detalhes, **Then** vejo nome, preço, descrição, imagem e nomes de categorias sem duplicação, sem depender da sua presença na página atual.
6. **Given** produto não encontrado ou falha ao ler catálogo/detalhes, **When** a leitura termina sem dados utilizáveis, **Then** recebo indicação distinta de inexistência ou falha, posso tentar a leitura novamente e meu carrinho não é alterado; não vejo falha como catálogo vazio ou preço zero.
7. **Given** filtro, página ou produto selecionado A seguido de seleção B, **When** a leitura de A termina depois da de B, **Then** os dados de A não são apresentados como se correspondessem a B.
8. **Given** produto legado com preço zero, sem categorias ou fora das regras atuais de escrita, **When** consulto catálogo ou detalhes, **Then** os dados continuam legíveis conforme os contratos existentes; leitura não regulariza nem torna o produto automaticamente elegível para compra.

---

### User Story 2 - Montar e revisar o carrinho público (Priority: P1)

Como consumidor, quero adicionar e remover produtos e alterar quantidades, reconhecendo itens, subtotais e total antes de confirmar uma compra.

**Why this priority**: Entrega o caso Gerenciar carrinho e evita que a interface altere silenciosamente a intenção de compra.

**Independent Test**: Montar e editar um carrinho sem login, incluindo limites e produtos indisponíveis, sem registrar pedido.

**Acceptance Scenarios**:

1. **Given** carrinho vazio, **When** o consulto, **Then** vejo ausência de itens e total zero, posso continuar no catálogo e não posso confirmar pedido vazio.
2. **Given** dois produtos de preços de prévia 10,00 e 7,50, **When** adiciono respectivamente duas e três unidades, **Then** vejo identificador, nome, preço de prévia, quantidade e subtotais 20,00/22,50, com total de prévia 42,50, sem frete ou descontos.
3. **Given** uma linha de determinado produto com quantidade dois, **When** adiciono o mesmo produto novamente com uma unidade, **Then** a linha única passa a três, sem duplicar o produto; os demais itens permanecem iguais.
4. **Given** linha com quantidade positiva, **When** informo outra quantidade válida ou incremento/decremento dentro do intervalo aceito, **Then** somente essa quantidade e os valores de prévia correspondentes são atualizados.
5. **Given** linha com uma unidade, **When** tento decrementar abaixo de um, **Then** ela permanece com uma unidade e reconheço que a remoção exige ação explícita; ao remover explicitamente a última linha, obtenho carrinho vazio.
6. **Given** quantidade anterior válida, **When** informo zero, negativo, fração, texto não inteiro ou valor acima de 2.147.483.647, **Then** a alteração é rejeitada de forma perceptível, preservando a quantidade anterior, sem coerção ou truncamento.
7. **Given** linha na capacidade máxima de 2.147.483.647 unidades, **When** tento incrementar ou somar nova adição do mesmo produto, **Then** a soma é rejeitada sem alteração; esse limite é de representação herdado, não promessa de estoque ou de total monetário representável.
8. **Given** item já selecionado cujo produto foi removido ou tem preço inválido para compra, **When** essa condição é identificada, **Then** o item permanece sinalizado, posso removê-lo/corrigi-lo e não o confirmo como elegível; ele não é descartado silenciosamente nem recebe preço inventado.
9. **Given** carrinho existente e tentativa de atualização da prévia que falha, **When** a leitura não permite confirmar os dados, **Then** os itens e quantidades são preservados, reconheço a prévia como não atualizada e não ocorre envio de pedido.

---

### User Story 3 - Retomar o estado da mesma aba (Priority: P1)

Como consumidor, quero recarregar a aba sem perder meu carrinho ou esquecer que uma confirmação pode ter sido enviada, mantendo independência de outras abas.

**Why this priority**: Recarga não deve apagar intenção de compra nem provocar repetição involuntária.

**Independent Test**: Recarregar e encerrar sessões de abas com carrinho, envio em andamento e tentativa incerta, observando ausência de novas confirmações automáticas.

**Acceptance Scenarios**:

1. **Given** carrinho com itens e quantidades na aba, **When** recarrego durante a mesma sessão, **Then** retomo as mesmas linhas e quantidades, com seus vínculos e avisos aplicáveis, sem registrar pedido.
2. **Given** duas abas com sessões independentes e carrinhos distintos, **When** altero o carrinho de uma delas, **Then** a outra não recebe essas alterações ou a confirmação daquela aba por sincronização.
3. **Given** encerramento da sessão da aba e posterior nova sessão, **When** abro a jornada novamente, **Then** ela não recupera duradouramente o carrinho ou as tentativas da sessão encerrada.
4. **Given** tentativa incerta na sessão, **When** recarrego a aba, **Then** a informação da incerteza e os dados da tentativa são preservados, vinculados ao titular original e sem reenvio.
5. **Given** envio em andamento e recarga antes de obter confirmação utilizável, **When** retomo sem poder estabelecer seu resultado, **Then** reconheço resultado incerto, preservo a tentativa e não crio outro envio automaticamente.
6. **Given** pedido possivelmente ou efetivamente registrado, **When** a sessão da aba termina e seu estado local é descartado, **Then** esse descarte não é apresentado como cancelamento, rollback ou prova de ausência de pedido no servidor.
7. **Given** carrinho preservado após recarga, **When** inicio uma confirmação deliberada, **Then** ainda preciso satisfazer autenticação, atualização da prévia e demais condições atuais; recuperar o carrinho não garante autenticação ou preço congelado.

---

### User Story 4 - Autenticar sem misturar titulares (Priority: P1)

Como consumidor, quero autenticar para confirmar, renovar a autenticação do mesmo titular quando necessário e reconhecer as consequências de sair ou trocar de conta.

**Why this priority**: O pedido deve pertencer ao titular correto sem transferência silenciosa do carrinho ou exposição de tentativas de outra pessoa.

**Independent Test**: Usar contas distintas e autenticação expirada com carrinho já montado, incluindo montagem com a conta já autenticada e novo carrinho após compra concluída, sem depender de pagamento ou gestão administrativa.

**Acceptance Scenarios**:

1. **Given** carrinho anônimo não vazio, **When** tento confirmar, **Then** sou conduzido à autenticação existente sem enviar pedido ou perder os itens.
2. **Given** carrinho anônimo, **When** autentico com sucesso como Cliente, **Then** os itens são preservados e vinculados à conta autenticada para a confirmação, sem envio automático após o login.
3. **Given** conta somente ADMIN, **When** autentico e satisfaço as demais condições, **Then** posso comprar para mim conforme o comportamento herdado, sem escolher outro titular ou obter telas administrativas nesta jornada.
4. **Given** carrinho existente, **When** o login recebe entrada inválida, credenciais rejeitadas, falha interna ou resposta ilegível, **Then** reconheço que a autenticação não foi concluída de modo utilizável, o carrinho permanece e não ocorre pedido; senha e material de autenticação não aparecem em erros ou dados do carrinho.
5. **Given** carrinho vinculado a A e autenticação expirada, **When** autentico novamente como a mesma conta A, **Then** preservo itens e avisos; isso é renovação da autenticação do mesmo titular, não transferência de conta.
6. **Given** carrinho vinculado a A, **When** efetivo saída ou troca para B, **Then** recebo previamente aviso de descarte do carrinho e os itens de A não passam automaticamente para B; sem efetivar a ação, o carrinho anterior não é descartado por mera tentativa de login.
7. **Given** A e B com dados de apresentação semelhantes, **When** comparo a conta que autenticou, **Then** a identificação da conta, e não semelhança de nomes, decide se houve renovação ou troca; se não puder estabelecer essa continuidade, a confirmação permanece bloqueada.
8. **Given** autenticação sem CLIENT nem ADMIN ou permissão retirada antes do registro, **When** tento confirmar, **Then** a recusa existente é apresentada sem simular sucesso, escolher outro titular ou apagar itens para esconder a rejeição.
9. **Given** saída/troca de conta durante envio ou com tentativa incerta, **When** o contexto de conta muda, **Then** o aviso também informa que o descarte não desfaz o envio; a tentativa mantém o titular original, não é transferida nem exibida como pedido da nova conta, e sua informação incerta é conservada de forma protegida na sessão.
10. **Given** conta A já autenticada e carrinho vazio, **When** incluo o primeiro item e depois efetivo a saída, **Then** o carrinho fica vinculado a A desde essa inclusão, sem depender de novo login; antes da saída recebo o aviso aprovado e, ao sair, o carrinho é descartado, sem conservar os itens como carrinho anônimo.
11. **Given** compra concluída com sucesso, carrinho esvaziado e conta A ainda autenticada, **When** monto um novo carrinho e depois efetivo a troca para B, **Then** o novo carrinho fica vinculado a A desde seu primeiro item, sem evento posterior de login; recebo aviso antes da troca e o carrinho é descartado, sem torná-lo anônimo ou transferir itens a B, preservando o pedido já criado.
12. **Given** carrinho iniciado com A já autenticado, inclusive após compra concluída, e posterior expiração da autenticação, **When** autentico novamente como A, **Then** preservo os itens e o vínculo original, sem tratar a renovação como troca; se efetivo troca para B em vez dessa renovação, aplico aviso e descarte, sem transferir o carrinho ou torná-lo anônimo.

---

### User Story 5 - Confirmar uma compra e reconhecer o pedido criado (Priority: P1)

Como Cliente ou Admin autenticado, quero confirmar os itens revisados e ver os dados do pedido efetivamente criado, com valores determinados pelo sistema.

**Why this priority**: Completa a jornada com resultado verificável e esvaziamento do carrinho após sucesso comprovado.

**Independent Test**: Confirmar carrinho conhecido e conferir pedido, titular, itens e valores retornados; exercitar alterações de preço e rejeições sem usar pagamento.

**Acceptance Scenarios**:

1. **Given** carrinho não vazio e titular autenticado autorizado, **When** confirmo deliberadamente após atualizar a prévia com sucesso, **Then** envio somente identificadores e quantidades, uma linha por produto, sem escolher titular, preços, total, estado ou identificação do pedido.
2. **Given** leitura da prévia com falha ou item sinalizado como inválido para compra, **When** tento confirmar, **Then** reconheço o impedimento e não há envio de pedido; o carrinho não é esvaziado.
3. **Given** primeira confirmação em andamento, **When** repito a ação de confirmar ou tento alterar itens/quantidades, **Then** permanece apenas uma tentativa ativa naquela aba e a composição enviada não muda.
4. **Given** prévia com preço 10,00 e preço vigente 12,00 obtido pelo backend no registro para duas unidades, **When** recebo confirmação válida, **Then** apresento o preço 12,00 e subtotal 24,00 retornados, sem prometer congelamento na prévia ou substituir o resultado por cálculo antigo.
5. **Given** resposta 201 válida da tentativa, **When** apresento o pedido criado, **Then** mostro identificação, instante, estado aguardando pagamento, itens, quantidades, preços, subtotais e total do resultado, preservo o titular correspondente e esvazio o carrinho confirmado.
6. **Given** nome de produto conhecido pelo consumidor, **When** o utilizo na apresentação da confirmação, **Then** não o apresento como nome histórico garantido pelo registro; sua ausência no retorno não é preenchida com uma falsa garantia de snapshot.
7. **Given** rejeição conhecida de entrada, autenticação/permissão ou regra de compra, **When** recebo resultado utilizável com essa categoria, **Then** apresento a rejeição e preservo itens para correção ou novo login, sem reenviar após a correção automaticamente.
8. **Given** capacidade monetária excedida, preço inválido ou produto que deixou de existir entre prévia e registro, **When** o registro rejeita a compra, **Then** reconheço a rejeição integral, não removo silenciosamente uma linha nem envio só os demais itens e não altero valores para forçar aceitação.
9. **Given** pedido já registrado, **When** catálogo/preço atual muda ou o carrinho local é editado posteriormente, **Then** os valores da confirmação recebida não são recalculados pelo catálogo e a jornada não modifica pedido, pagamento, produtos, categorias ou contas anteriores.

---

### User Story 6 - Lidar com resultado incerto sem duplicar involuntariamente (Priority: P1)

Como consumidor, quero saber quando não foi possível determinar o resultado de uma confirmação e decidir conscientemente sobre qualquer novo envio.

**Why this priority**: Cada novo envio válido cria outro pedido; ausência de confirmação não demonstra ausência de compra.

**Independent Test**: Interromper a observação de uma tentativa, recarregar e obter respostas inutilizáveis, verificando conservação da incerteza e ausência de reenvio automático; conferir separadamente um novo envio deliberado.

**Acceptance Scenarios**:

1. **Given** tentativa enviada e timeout ou interrupção de comunicação, **When** não disponho de confirmação utilizável nem rejeição conhecida, **Then** vejo resultado incerto, preservo a composição enviada e o titular e não vejo mensagem que afirme compra inexistente ou rollback.
2. **Given** resposta 201 ilegível, incompleta ou incompatível com a tentativa/titular, **When** não posso utilizá-la como confirmação válida, **Then** não esvazio o carrinho nem anuncio sucesso; trato o resultado como incerto, sem reenviar.
3. **Given** falha interna ou outra falha de resultado físico desconhecido, **When** recebo esse resultado, **Then** não deduzo ausência de pedido apenas pelo status de erro; preservo a incerteza e não aciono novo envio automático.
4. **Given** pedido efetivado cuja confirmação não chegou, **When** a sessão registra a tentativa como incerta, **Then** não tenta desfazer, cancelar ou compensar o pedido no servidor.
5. **Given** tentativa incerta, **When** recarrego, navego de volta, autentico novamente ou recupero a comunicação, **Then** nenhuma dessas ações reenvia a tentativa por si só.
6. **Given** conferência auxiliar por consulta própria, **When** encontro itens coincidentes ou não encontro correspondência aparente, **Then** nenhum dos resultados identifica conclusivamente a tentativa nem autoriza leitura alheia, confirmação automática ou reenvio; falha da consulta também não resolve a incerteza.
7. **Given** tentativa incerta preservada, **When** escolho deliberadamente fazer novo envio, **Then** recebo antes dele aviso de que pode criar outro pedido; o envio depende de nova decisão explícita e das condições atuais de conta, carrinho e prévia.
8. **Given** novo envio deliberado válido após tentativa anterior equivalente, **When** ele conclui, **Then** a interface admite outro identificador de pedido, sem exigir deduplicação/idempotência do backend, reutilizar confirmação antiga ou apagar a incerteza anterior por causa desse sucesso.
9. **Given** resultado tardio de tentativa de A após mudança para B, **When** esse resultado chega, **Then** ele não confirma compra de B nem esvazia o carrinho de B; se não houver confirmação utilizável no contexto correto, a tentativa anterior permanece incerta.
10. **Given** informações de tentativa incerta preservadas na sessão, **When** outra conta utiliza a mesma aba, **Then** os dados do titular anterior não ficam acessíveis como seus próprios dados; preservar a informação não significa transferir carrinho, credenciais ou autorização.
11. **Given** resposta tardia da tentativa anterior e carrinho já revisado ou nova tentativa do mesmo titular, **When** o resultado anterior se torna utilizável, **Then** ele não é apresentado como resultado da nova tentativa nem esvazia o carrinho posterior; cada resultado permanece associado à composição e à tentativa correspondentes.

### Edge Cases

- Catálogo vazio, filtro sem correspondências, página além dos resultados e falha de leitura são resultados distintos.
- Conclusões de leitura fora de ordem não podem mudar a seleção apresentada.
- Produto legado legível pode não ser elegível para compra; preço zero não é convertido em preço positivo.
- Quantidade no máximo herdado pode produzir total não representável; capacidade de quantidade não é disponibilidade nem capacidade financeira ilimitada.
- Item removido do catálogo permanece sinalizado no carrinho; não se compra silenciosamente só o subconjunto válido.
- Recarregar preserva a sessão da aba e a incerteza; encerrar a sessão descarta estado local sem cancelar compras.
- Restrição de uma tentativa ativa é por carrinho da aba, sem promessa de impedir pedidos deliberados em abas distintas.
- Autenticação expirada não equivale a troca de titular; nomes semelhantes não provam mesma conta.
- Carrinho iniciado já autenticado, inclusive após compra concluída sem sair da conta, vincula-se ao titular desde o primeiro item; saída/troca descarta esse carrinho com aviso, sem convertê-lo em anônimo, e renovação do mesmo titular após expiração preserva o vínculo.
- Falha de login não cria pedido; autenticar com sucesso não reenvia automaticamente a confirmação.
- Sucesso 201 sem confirmação utilizável é incerto; falha interna não prova rollback físico.
- Novo sucesso não reclassifica a tentativa incerta anterior; ausência ou coincidência em consulta própria não é correlação conclusiva.
- Descarte do carrinho na saída/troca não deve descartar a informação incerta exigida até o fim da sessão nem expô-la ao novo titular.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A jornada DEVE permitir acesso público ao catálogo com nome, imagem e preço, utilizando filtro de nome e ordenação existentes, sem alterar dados armazenados ou restringir a consulta por autenticação.
- **FR-002**: A navegação DEVE preservar paginação, padrões, limites e totais da consulta existente: página inicial zero, tamanho padrão 12, tamanhos aceitos 1–50 e totais relativos ao conjunto filtrado. Filtro vazio/ausente não restringe e não há novo filtro ou ordenação.
- **FR-003**: A pessoa DEVE poder consultar detalhes por identificação, com nome, descrição, imagem, preço e nomes das categorias, independentemente da pesquisa/listagem atual.
- **FR-004**: Leituras DEVEM distinguir sucesso vazio, inexistência e falha, permitir nova tentativa de leitura e impedir apresentação de resposta antiga como seleção atual. Falha ou dado ilegível NÃO DEVE alterar o carrinho, fabricar valores ou permitir confirmar prévia não atualizada.
- **FR-005**: O carrinho DEVE ser utilizável anonimamente e permitir adicionar e remover produtos. Adição repetida DEVE somar quantidade na mesma linha por identificação, sem enviar linhas duplicadas para registro.
- **FR-006**: O carrinho DEVE apresentar lista de itens com identificação, nome, preço de prévia, quantidade e subtotal, além do total de prévia. Vazio DEVE ser identificável, com total zero e sem confirmação habilitada.
- **FR-007**: Quantidades DEVEM ser inteiros positivos de 1 a 2.147.483.647, conforme capacidade vigente. Entrada inválida e soma/incremento acima da capacidade DEVEM ser rejeitados sem coerção, truncamento ou alteração silenciosa do valor anterior; não há novo teto comercial de quantidade ou número de linhas.
- **FR-008**: Decrementar abaixo de um NÃO DEVE remover implicitamente o item. Remoção DEVE ser explícita; retirar a última linha DEVE resultar em carrinho vazio.
- **FR-009**: Produto removido ou com preço inválido para compra DEVE permanecer sinalizado para correção, sem descarte silencioso. Falha de leitura NÃO DEVE ser classificada automaticamente como inexistência ou preço inválido.
- **FR-010**: A jornada DEVE atualizar a prévia antes do envio. Falha nessa atualização ou impedimento identificado DEVE ser apresentado, preservando itens e impedindo o envio enquanto essa condição não for superada.
- **FR-011**: O backend DEVE continuar como autoridade do preço definitivo e dos valores do pedido. A prévia NÃO DEVE prometer congelamento entre leitura e registro nem modificar preço/quantidade para contornar rejeição. O cálculo de prévia usa preço exibido vezes quantidade e soma de subtotais, sem frete, descontos ou acréscimos.
- **FR-012**: Estado DEVE pertencer à sessão da aba, ser preservado em recarga e não ser sincronizado com outras abas/dispositivos ou recuperado duradouramente após seu encerramento. Isso abrange carrinho, vínculo do titular e informação de tentativa incerta.
- **FR-013**: Descartar o estado local no fim da sessão NÃO DEVE ser apresentado como cancelamento, reversão, não envio ou prova de ausência de pedido no servidor.
- **FR-014**: Autenticar um carrinho anônimo DEVE preservar seus itens e vincular a confirmação ao titular autenticado, sem escolher outro comprador nem enviar pedido automaticamente. Carrinho iniciado enquanto a conta já está autenticada DEVE ficar vinculado a esse titular desde a inclusão do primeiro item, inclusive quando for um novo carrinho montado após concluir uma compra sem sair da conta. O vínculo NÃO DEVE depender exclusivamente de um evento posterior de login.
- **FR-015**: O login DEVE reutilizar o comportamento existente por nome exato e senha original, incluindo D009-01 e seu domínio aditivo; email/nome pessoal NÃO DEVEM virar identificadores alternativos, e limites cadastrais novos NÃO DEVEM restringir credenciais anteriores.
- **FR-016**: Entrada inválida, credenciais rejeitadas, falha de processamento/comunicação ou resposta de login inutilizável DEVEM impedir que se anuncie autenticação concluída ou se envie pedido com base nessa tentativa. O carrinho DEVE ser preservado.
- **FR-017**: Autenticação expirada DEVE exigir novo login antes de confirmar. A jornada DEVE distinguir renovação da mesma conta de troca de conta por identidade do titular, sem usar aparência/nome semelhante como prova. Sem continuidade estabelecida, NÃO DEVE confirmar com o vínculo anterior.
- **FR-018**: Efetivar saída ou troca de conta após vínculo DEVE ser precedido de aviso de descarte, impedir transferência automática dos itens e impedir que resultado tardio da conta anterior altere o carrinho da nova. Tentativa incerta DEVE manter seu titular e sua informação protegida até o fim da sessão; sair NÃO DEVE ser apresentado como desfazer o envio. O aviso e o descarte aprovado DEVEM também ser aplicados ao carrinho iniciado já autenticado, inclusive após compra concluída, sem convertê-lo em anônimo ou transferi-lo automaticamente a outro titular. A renovação da autenticação do mesmo titular após expiração DEVE preservar itens e vínculo, conforme FR-017, sem ser tratada como saída ou troca.
- **FR-019**: Confirmação DEVE requerer carrinho não vazio e conta autenticada autorizada, CLIENT ou ADMIN conforme a 004, exclusivamente para si. Não DEVE ampliar perfis, permitir compra para terceiros ou simular sucesso de uma recusa de acesso.
- **FR-020**: Somente uma tentativa DEVE estar ativa no carrinho da aba. Itens e quantidades enviados DEVEM permanecer congelados durante a conclusão; novas ações de confirmar NÃO DEVEM iniciar tentativa paralela na mesma aba.
- **FR-021**: Cada tentativa DEVE conservar a composição enviada e o titular correspondente. O registro DEVE receber somente uma linha por produto com identificação e quantidade; preços, totais, comprador, identificação, instante e estado do pedido NÃO DEVEM ser escolhidos pelo consumidor.
- **FR-022**: Somente 201 com confirmação válida e correspondente à tentativa/titular DEVE produzir anúncio de sucesso e esvaziamento do carrinho confirmado. A apresentação DEVE usar identificação, instante, estado, itens e todos os valores financeiros retornados pelo backend, sem substituí-los por prévia antiga. Resultado tardio NÃO DEVE esvaziar carrinho posterior nem ser atribuído a nova tentativa, mesmo do mesmo titular.
- **FR-023**: Nome obtido dos dados do consumidor PODE complementar a apresentação, mas NÃO DEVE ser apresentado como snapshot histórico garantido pelo registro; ausência desse campo no retorno NÃO DEVE gerar garantia inventada.
- **FR-024**: Rejeição conhecida e utilizável DEVE ser apresentada preservando os itens para correção ou autenticação. Nenhum item DEVE ser omitido ou alterado silenciosamente para registrar apenas parte do carrinho.
- **FR-025**: Timeout, interrupção, resposta de confirmação ilegível/incompleta/incompatível ou falha de resultado físico desconhecido DEVEM produzir indicação de incerteza, conservação da tentativa e ausência de anúncio de sucesso ou rollback presumidos.
- **FR-026**: A jornada NÃO DEVE reenviar automaticamente pedido por timeout, falha, recarga, navegação, reautenticação, recuperação da comunicação ou simples retorno à tela. Não DEVE introduzir idempotência, compensação ou nova regra de repetição no backend.
- **FR-027**: Ao retomar uma tentativa em andamento sem estabelecer resultado utilizável, a jornada DEVE conservar a composição/titular e indicar incerteza, sem assumir que ela nunca foi enviada ou iniciar outro envio.
- **FR-028**: Novo envio após resultado incerto DEVE exigir decisão explícita precedida de aviso de possível criação de outro pedido e cumprir as condições atuais de conta, carrinho e prévia. Cada novo envio válido continua criando outro pedido, inclusive com itens iguais.
- **FR-029**: Novo envio, novo sucesso, descarte do carrinho ou coincidência/ausência em consulta própria NÃO DEVEM resolver ou apagar silenciosamente a informação de uma tentativa anterior ainda incerta durante sua sessão. O novo resultado não substitui a identidade daquela tentativa.
- **FR-030**: Consulta própria, quando utilizada como apoio, DEVE respeitar os contratos e titularidade existentes; coincidência de itens NÃO DEVE ser declarada correlação conclusiva da tentativa. Falha ou ausência aparente de correspondência NÃO DEVE comprovar inexistência de compra. Esse apoio não exige histórico completo de pedidos na 010.
- **FR-031**: Senhas, credenciais de autenticação, segredos e dados de outros titulares NÃO DEVEM ser expostos em mensagens, confirmação, representação do carrinho ou da tentativa e diagnósticos da jornada. Retenção exigida de carrinho/tentativa NÃO DEVE ser interpretada como exigência de reter senha; estratégia de autenticação permanece para planejamento.
- **FR-032**: A jornada DEVE preservar os contratos e comportamentos vigentes 001–009, incluindo leitura de legados, login/D009-01, autorização/titularidade, valores históricos e quitação 008. Não DEVE criar novas operações no backend, alterar pedidos existentes ou ampliar o escopo administrativo.

### Key Entities *(include if feature involves data)*

- **Sessão da aba**: Limite de vida e isolamento do estado consumidor; inclui recarga e termina com seu encerramento, sem promessa de recuperação duradoura.
- **Produto consultado**: Identificação e dados públicos obtidos no catálogo/detalhe, sem garantia de reserva ou de preço futuro.
- **Carrinho e linha**: Intenção local de compra, uma linha por produto, quantidade positiva e dados/valores de prévia; pode existir sem autenticação.
- **Titular vinculado**: Conta à qual a intenção de confirmação pertence; não é apenas nome de apresentação nem permissão escolhida pelo consumidor.
- **Tentativa de confirmação**: Composição enviada, titular e resultado conhecido ou incerto, distinta do carrinho editável e de eventual pedido criado. Nova tentativa não resolve a anterior.
- **Confirmação de pedido**: Resultado válido retornado após registro, com identificação e valores definitivos. Nome conhecido pelo consumidor não integra uma garantia adicional de histórico.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos cenários US1.1–8, a pessoa distingue resultados/falhas e encontra os mesmos produtos, dados públicos e totais da consulta vigente, sem alteração involuntária do carrinho.
- **SC-002**: Em 100% dos cenários US2.1–9, o carrinho contém uma linha por produto, quantidades exatas e prévias coerentes quando calculáveis; inválidos são perceptíveis e não provocam truncamento, remoção silenciosa ou envio.
- **SC-003**: Em 100% dos cenários US3.1–7, recarga conserva o estado exigido e não cria confirmação; alterações de uma aba não se sincronizam com outra e fim da sessão não é apresentado como reversão de pedido.
- **SC-004**: Em 100% dos cenários US4.1–12, login/reautenticação/saída/troca preservam ou descartam o carrinho conforme a política, sem compra ou transferência de dados para titular incorreto.
- **SC-005**: Em 100% dos cenários US5.1–6, existe no máximo uma tentativa ativa por carrinho da aba, sem edição da composição enviada; sucesso válido apresenta os valores retornados e esvazia o carrinho confirmado.
- **SC-006**: Em 100% dos cenários de rejeição e preservação US5.7–9, a pessoa reconhece o resultado e conserva a intenção corrigível, sem compra parcial, alteração de históricos ou sucesso simulado.
- **SC-007**: Em 100% dos cenários US6.1–11, a pessoa reconhece a incerteza e sua continuidade quando ela permanece, distingue resultados de tentativas diferentes e não recebe reenvio automático ou inferência conclusiva por coincidência; todo novo envio deliberado é precedido do aviso de possível outro pedido.
- **SC-008**: No conjunto de cenários de regressão relacionado às dependências 001–009 e aos requisitos FR-015/019/030–032, nenhuma jornada existente recebe mudança de contrato, titularidade, autorização ou valores financeiros por causa da 010.

## Assumptions

### Fontes: requisitos do PDF, páginas e limites

- PDF lido integralmente (oito páginas): `F:/- Specialization -/Java Spring Professional/Documento de requisitos DSCommerce.pdf`, 1.638.840 bytes, SHA-256 `7f1d961ceec8596dd592e3580360a6826f2abff067e921b4ac5ebc4c6ef9f7ec`. É a cópia anotada fornecida pelo usuário; seu hash difere do levantamento histórico 009. Não se declara identidade byte a byte com aquela fonte.
- Página 3, Premissas e Visão geral: finalidade educacional, telas/fluxos, catálogo, detalhes, carrinho público e pedidos. Página 4, Modelo conceitual: preço da venda preservado no item e perfis; os tipos/classes do desenho não escolhem tecnologia da 010.
- Páginas 4–5, Casos de uso/Atores: catálogo, carrinho e login públicos; pedido autenticado; Admin também realiza ações de Cliente. Categorias, usuários, atualização de perfil e relatório por data são pendências reais do sistema, não entregas implícitas desta feature.
- Páginas 5–6, Consultar catálogo: nome, imagem, preço, ordenação por nome, parte opcional do nome e tamanho padrão 12.
- Páginas 7–8, Login/Gerenciar carrinho: login por nome/senha, retorno de credencial, inclusão/remoção e alteração de quantidade; detalhe com nome/preço/descrição/imagem/categorias; carrinho com lista/total e item com identificação/nome/preço/quantidade/subtotal.
- Página 8, Registrar pedido: Cliente logado, carrinho não vazio, apresentação dos dados e identificação do pedido e carrinho vazio após conclusão. A 010 realiza essa pós-condição no consumidor sem atribuí-la retroativamente ao backend 004.
- Marcações e anotações de código do PDF são apoio de estudo, não novas políticas nem escolhas de implementação. O protótipo referenciado no PDF não foi tratado como especificação visual normativa adicional nesta etapa.

### Políticas expressamente aprovadas nesta solicitação

1. Recorte consumidor com catálogo/filtros/paginação existentes, detalhes, carrinho, login para confirmar e apresentação do pedido; reutilizar contratos sem ampliar APIs.
2. Carrinho anônimo preservado ao autenticar; após vínculo, aviso de descarte para sair/trocar e nenhuma transferência automática. Expiração exige login e renovação do mesmo titular difere de troca. Esclarecimento aprovado na correção do P2: carrinho iniciado já autenticado vincula-se ao titular desde o primeiro item, inclusive após compra concluída sem sair da conta; não depende de login posterior e segue o mesmo aviso/descarte, sem conversão em anônimo.
3. Estado por aba conservado em recarga, incluindo informação de tentativa incerta; sem persistência duradoura/sincronização. Encerramento descarta estado local e não demonstra resultado do pedido no servidor.
4. Produto repetido soma em linha única; incrementos acima da capacidade são rejeitados, sem truncamento; rejeição de linhas duplicadas no backend preservada.
5. Quantidades inteiras positivas na capacidade atual; sem remoção implícita abaixo de um. Produto removido/preço inválido permanece sinalizado; prévia atualizada antes do envio, com preço definitivo do backend e sem congelamento.
6. Uma tentativa ativa por carrinho da aba, com composição congelada. 201 válido confirma e esvazia; rejeição conhecida preserva; desconhecido conserva incerteza e nunca reenvia automaticamente. Consulta própria não correlaciona conclusivamente; novo envio deliberado exige aviso de possível outro pedido.
7. Confirmação usa valores financeiros retornados; nome conhecido pelo consumidor não é snapshot histórico garantido. As exclusões abaixo foram aprovadas e não encerram o backlog.

### Dependências e comportamentos herdados

- A [constituição](../../.specify/memory/constitution.md) governa o projeto. Esta especificação define resultados e fronteiras, não tecnologia da interface, framework, armazenamento ou estratégia de tokens. Essas decisões pertencem ao planejamento futuro.
- [001](../001-consulta-catalogo-produtos/spec.md), [002](../002-visualizar-detalhes-produto/contracts/product-detail-openapi.yaml) e [006](../006-filtrar-catalogo-produtos/contracts/public-products-openapi.yaml) fornecem leitura pública, detalhes e extensão do filtro.006 sucede especificamente o antigo comportamento de ignorar nome da 001; não são duas alternativas simultâneas.
- [003](../003-login-autenticacao/contracts/login-openapi.yaml) fornece login por nome/senha. O [delta 009/D009-01](../009-cadastrar-cliente/spec.md#evolução-aprovada-do-login--d009-01) preserva nome exato/senha original, credenciais anteriores e domínio aditivo aprovado. O contrato histórico 003 isolado não redefine nem restringe esse delta.
- [004](../004-registrar-pedido/spec.md), [contrato de registro](../004-registrar-pedido/contracts/orders-openapi.yaml) e [suas fronteiras](../004-registrar-pedido/contracts/README.md) fornecem titularidade, capacidade, representação e repetição. Cada novo POST válido cria outro pedido; não há deduplicação ou Idempotency-Key. A 010 não modifica essa regra.
- A 004 recebe apenas identificações/quantidades, rejeita produto repetido e determina preços/valores. Quantidade usa a capacidade 1–2.147.483.647; valores do pedido têm capacidade decimal existente e duas casas exatas, sem perda silenciosa. Não há novo limite comercial da 010 para quantidade/número de itens.
- Preço vigente no registro e subtotal/total sem frete/descontos são as assunções A2/A3 adotadas na 004 e hoje comportamentos existentes; não são detalhamento atribuído ao PDF. Preço positivo e rejeição de linhas repetidas foram decisões aprovadas naquela feature. A prévia da 010 não substitui essa autoridade.
- A confirmação atual contém identificação do pedido/titular, instante, estado, itens com identificação/quantidade/preço/subtotal e total; não contém nome histórico de produto. Utilizar nome conhecido do consumidor não amplia essa garantia.
- [007](../007-consultar-meus-pedidos/spec.md) e a evolução [008 de consultas próprias](../008-registrar-pagamento/contracts/own-orders-openapi.yaml), segundo a [precedência 008](../008-registrar-pagamento/contracts/README.md), fornecem apoio de leitura exclusivamente própria e estados WAITING_PAYMENT/PAID. ADMIN quitar compra alheia não autoriza consultá-la nesta jornada. Apoio eventual não exige entregar histórico completo de pedidos.
- As palavras Draft/planned/estado local nos artefatos históricos não substituem código ou integração: a base observada desta autoria é main local/remota limpa em `6b90e6f44ae2d0f407e7f6efd484a485c560922d`, merge do PR #9, com 001–009. Nenhuma evidência de teste anterior é aprovação funcional da 010.
- A [exceção IV005](../005-manter-produtos/plan.md#gate-iv--achado-exceção-e-acompanhamento) permanece **EXCEÇÃO DOCUMENTADA, sem PASS estrito**. Não é ampliada ou corrigida por esta especificação. Evidências Windows/H2 e Ubuntu/H2 permanecem distintas; PostgreSQL, produção, crash recovery e commit indeterminado continuam fora da comprovação.

### Assunções delimitadoras e dúvidas

- A expressão "mesmo titular" significa a mesma identidade de conta, não coincidência de nome ou aparência. O mecanismo de estabelecer essa identidade será desenhado depois; não se escolhe leitura/armazenamento de token nesta especificação.
- A aplicação conjunta das políticas de descarte e preservação exige distinguir carrinho descartável de registro temporário da tentativa incerta: sair/trocar não transfere itens nem torna a tentativa dado da nova conta, mas sua informação continua protegida até o fim da sessão. Não há recuperação entre sessões.
- Se a continuidade de um envio não puder ser estabelecida após recarga, o resultado é incerto, não "não enviado". Recarregar não é encerrar a sessão; fechar/encerrar é. Recuperação após encerramento, duplicação de aba e restauração extraordinária pelo ambiente não recebem garantia de recuperação ou sincronização.
- "Rejeição conhecida" exige resposta utilizável cuja categoria vigente indique recusa. Erro de transporte, resposta ilegível/incompatível e falha interna de resultado físico desconhecido não são prova de recusa anterior ao commit. Uma falha 500, por si só, não prova ausência de pedido.
- Confirmação válida é resultado utilizável do registro correspondente à tentativa e ao titular, com campos/valores exigidos pelo contrato vigente; somente o número 201 não basta. Novo sucesso não resolve automaticamente uma tentativa anterior.
- Não se exige nova precedência de erros, SLA, carga, limite comercial, desenho visual ou correlação que os contratos não oferecem. Recarga/conservação de estado não significa conservação de senha ou garantia de autenticação.
- Não restam dúvidas materiais de negócio identificadas além das políticas já aprovadas e das interpretações delimitadoras acima. Detalhes de interface, acessibilidade, mecanismos de sessão, autenticação, precisão da prévia e integração serão tratados no planejamento respeitando resultados, capacidades e preservação exata dos valores; não autorizam arredondar resultados do pedido ou inventar políticas.

### Fora do escopo e backlog preservado

- Novas APIs de carrinho, ampliação de contratos, idempotência, deduplicação, recuperação automática de confirmação, reenvio automático, compensação ou reversão de compra.
- Sincronização entre abas/dispositivos, persistência duradoura e recuperação do estado após encerramento da sessão da aba.
- Reserva/controle de estoque, frete, descontos, cobrança externa, pagamento em tela ou novas transições de pedido.
- Telas administrativas, edição de perfil, tela de cadastro público e histórico completo de pedidos. Não se exige nova tela de consulta auxiliar para correlação que o backend não oferece.
- CRUD de categorias/usuários e seus filtros, atualização própria de perfil e relatório administrativo por data continuam pendentes do PDF. Estados enviado/entregue/cancelado também permanecem fora desta entrega, com regras de transição não definidas aqui.
- Regularização de dados legados, alteração de preços históricos, perfis, credenciais, D009-01, constituição ou exceção IV005.
- Plan, research, data-model, contratos novos, tasks, implementação, dependências, execução de testes, publicação e implantação nesta solicitação.
