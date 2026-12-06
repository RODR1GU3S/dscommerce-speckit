# Matriz de validação futura — Feature 010

Fonte dos critérios: [spec aprovada](../spec.md). Esta matriz não muda requisitos/cenários nem representa execução. Cobertura planejada: seis histórias, 56 cenários, 32 FR e oito SC. Uma linha pode exigir vários testes; número de cenários não fixa quantidade descoberta/executada.

## Camadas e evidências

- **U**: Vitest de regra/reducer/codec puro, sem backend.
- **I**: Vitest de integração entre coordenador, HTTP e armazenamento controlados.
- **B**: Playwright em navegador com API controlada: atrasos, abort, corpos/status e relógio de UX determinísticos. Sem alegar persistência Java.
- **R**: Playwright com API Java real, login real e H2 descartável, observação independente pelo harness quando necessária. Controles de transporte explicitamente identificados não substituem serviço real.
- **J**: Regressões Java existentes 001–009 pelo Wrapper, separadas das provas UI. Inclui segurança, Bean Validation/JSON estrito, dinheiro, transações, logging e D009-01.
- **M**: Inspeção manual de acessibilidade/zoom/foco/leitor e limites do navegador; sem substituir testes de negócio.

Em todas as camadas: assert de chamadas POST do consumidor, ausência de retry e ausência de senha/token em armazenamento, URLs, logs e relatórios. Nas provas reais não registrar credenciais/Authorization/corpos de login, traces, HAR, storageState ou capturas que os exponham. Retries do runner 0. Não usar resultado anterior para aprovar nova revisão.

## Cenários individuais

| Cenário | FR | SC | Camadas | Preparação e oráculo observável |
| --- | --- | --- | --- | --- |
| US1.1 | FR-001, FR-002 | SC-001 | I,B,R | Público sem token; 12 por padrão, name/id, campos reais, nenhuma escrita |
| US1.2 | FR-002 | SC-001 | I,B,R | Cinco correspondências estáveis, size 2; páginas 2/2/1 e totais 5, sem IDs perdidos/repetidos |
| US1.3 | FR-001, FR-002 | SC-001 | I,B,R,J | Acentos/caixa/espaços/%/_; query codificada uma vez e resultado igual 006, vazio sem filtro |
| US1.4 | FR-002, FR-004 | SC-001 | I,B,R | Vazio bem-sucedido versus página além com totais mantidos; não exibir falha como vazio |
| US1.5 | FR-003 | SC-001 | I,B,R | Abrir ID fora do filtro; descrição/imagem/preço/categorias únicas do detalhe 002 |
| US1.6 | FR-003, FR-004 | SC-001 | I,B,R | 404 utilizável versus falha/JSON inválido; repetir só GET, carrinho idêntico, sem preço 0 inventado |
| US1.7 | FR-004 | SC-001 | U,I,B | Adiar A, concluir B, depois A; tela continua seleção B, incluindo detalhe e paginação |
| US1.8 | FR-003, FR-009, FR-032 | SC-001, SC-008 | I,B,R,J | Legado preço 0/sem categorias/fora da escrita permanece legível; inelegibilidade não regulariza produto |
| US2.1 | FR-005, FR-006, FR-019 | SC-002 | U,B | Vazio mostra total 0, caminho catálogo e 0 POST ao confirmar |
| US2.2 | FR-006, FR-011 | SC-002 | U,B,R | 10.00×2+7.50×3; 42.50 exato, campos da linha/subtotais 20.00/22.50 |
| US2.3 | FR-005, FR-007 | SC-002 | U,I,B | Mesmo ID quantidade 2+1 vira linha única 3; outras linhas intactas; corpo futuro sem duplicata |
| US2.4 | FR-007, FR-011 | SC-002 | U,B | Edição/incremento/decremento válidos alteram apenas linha e totais exatos |
| US2.5 | FR-008 | SC-002 | U,B | Decremento em 1 mantém linha/quantidade, remoção explícita da última resulta vazio |
| US2.6 | FR-007 | SC-002 | U,B | 0/negativo/fração/texto/2147483648 rejeitados; preservar valor anterior sem parse parcial |
| US2.7 | FR-005, FR-007, FR-011 | SC-002 | U,I,B | 2147483647+1 rejeitado sem alterar; não inferir estoque nem capacidade monetária ilimitada |
| US2.8 | FR-009, FR-010 | SC-002 | U,I,B,R | Produto removido/preço inválido após inclusão: linha sinalizada fica, correção/remoção explícita,0 POST |
| US2.9 | FR-004, FR-010 | SC-002 | I,B | Prévia falha; itens/quantidades ficam, aviso desatualizada e 0 POST |
| US3.1 | FR-012 | SC-003 | I,B,R | Reload mesma aba; linhas/owner/avisos restaurados, Bearer ausente e 0 POST automático |
| US3.2 | FR-012, FR-020 | SC-003 | B,R | Duas abas independentes sem opener; editar/confirmar uma não sincroniza outra |
| US3.3 | FR-012, FR-013 | SC-003 | B,M | Encerrar sessão normal e abrir nova independente; sem recuperação duradoura; registrar limites de restore/duplicação |
| US3.4 | FR-012, FR-025, FR-026, FR-029 | SC-003, SC-007 | U,I,B | Persistir tentativa incerta e reload; snapshot/owner/aviso intactos e 0 POST |
| US3.5 | FR-012, FR-026, FR-027 | SC-003, SC-007 | U,I,B,R | Reload depois de intenção/envio antes da resposta; restaurar UNCERTAIN, jamais concluir não enviado |
| US3.6 | FR-013, FR-029 | SC-003, SC-007 | B,R | Fechar/descartar após envio/commit; nenhum cancelamento/rollback ou prova de ausência; harness real observa pedido quando aplicável |
| US3.7 | FR-010, FR-012, FR-017 | SC-003 | I,B,R | Reload conserva carrinho; exige login e prévia atuais antes de decisão nova, sem promessa de preço congelado |
| US4.1 | FR-014, FR-019, FR-026 | SC-004 | I,B,R | Confirmar anônimo abre login, itens preservados,0 POST/orders |
| US4.2 | FR-014, FR-015 | SC-004 | U,I,B,R | Login real/controlado A vincula carrinho anônimo sem enviar pedido |
| US4.3 | FR-019, FR-032 | SC-004, SC-008 | I,B,R,J | Fixture ADMIN-only autentica/compra para si, accountId próprio, sem tela/admin ou comprador escolhido |
| US4.4 | FR-015, FR-016, FR-031 | SC-004, SC-008 | U,I,B,R,J,M | Login inválido/rejeitado/500/ilegível e representação inválida: sem sucesso/order, carrinho e sigilo preservados; modo comum literal, alternativa explícita com decodificação única e credencial exata até o backend; clipboard nativo como prova separada |
| US4.5 | FR-017, FR-018 | SC-004 | U,I,B,R | Expirar A, login A por ID igual mantém linhas/avisos; nenhuma troca/POST automático |
| US4.6 | FR-016, FR-018 | SC-004 | U,I,B,R | A→logout/B exige aviso; cancelar/falhar login mantém A; aceitar descarta sem transferência |
| US4.7 | FR-017, FR-019 | SC-004 | U,I,B,R | Contas com nomes parecidos e IDs distintos; ID decide; sem identidade utilizável bloqueia POST |
| US4.8 | FR-019, FR-024, FR-032 | SC-004, SC-008 | I,B,R,J | Conta sem perfil/revogação antes do POST recebe recusa real, mantém itens e não escolhe outro titular |
| US4.9 | FR-018, FR-020, FR-025, FR-029, FR-031 | SC-004, SC-007 | U,I,B,R | Troca durante envio/incerto: aviso não cancela, snapshot A protegido; B não vê/apropria resultado A |
| US4.10 | FR-014, FR-018 | SC-004 | U,I,B,R | A já autenticado, primeiro item vincula imediatamente; logout avisa e descarta, não torna anônimo |
| US4.11 | FR-014, FR-018, FR-022 | SC-004 | U,I,B,R | 201 anterior limpa; A continua, novo primeiro item vincula A; trocar B avisa/descarta, pedido anterior preservado |
| US4.12 | FR-014, FR-017, FR-018 | SC-004 | U,I,B,R | Carrinho já autenticado/pós-compra expira; mesmo A preserva, B exige aviso/descarte, sem transferência |
| US5.1 | FR-010, FR-019, FR-021, FR-032 | SC-005, SC-008 | U,I,B,R,J | Prévia atual+login; corpo só items/IDs inteiros exatos/quantidades únicas, titular inferido pelo servidor |
| US5.2 | FR-009, FR-010, FR-019 | SC-005 | U,I,B,R | Falha prévia/item inválido: bloqueio perceptível,0 POST e carrinho preservado |
| US5.3 | FR-020, FR-021 | SC-005 | U,I,B,R | Resposta atrasada, clique duplo/edição;1 chamada, composição/snapshot imutáveis até término da observação |
| US5.4 | FR-011, FR-022 | SC-005 | I,B,R | Prévia 10.00, backend 12.00×2; retorno 24.00 autoritativo, sem comparar preço como condição de sucesso |
| US5.5 | FR-021, FR-022 | SC-005 | I,B,R,J | 201 completo e válido; mostrar campos reais/owner/financeiros e limpar só carrinho correspondente |
| US5.6 | FR-022, FR-023 | SC-005 | I,B,R | Retorno sem productName aceito; nome conhecido é rótulo do consumidor sem garantia histórica |
| US5.7 | FR-016, FR-024, FR-026 | SC-006 | U,I,B,R,J | 400/401/403/404/422 utilizáveis; manter intenção corrigível, nenhum retry por correção/login |
| US5.8 | FR-007, FR-011, FR-024, FR-032 | SC-006, SC-008 | I,B,R,J | Corrida de remoção/preço inválido/overflow no registro: rejeição integral, sem alterar/omitir linha ou reenviar subconjunto |
| US5.9 | FR-011, FR-022, FR-032 | SC-006, SC-008 | I,B,R,J | Alterar catálogo/carrinho após sucesso; confirmação financeira imutável e nenhuma mutação de pedido/pagamento/produto/conta pela UI |
| US6.1 | FR-021, FR-025, FR-026 | SC-007 | U,I,B,R | Timeout/abort após POST possível; snapshot/owner persistidos, incerteza sem rollback/não envio e 0 retry |
| US6.2 | FR-022, FR-025 | SC-007 | I,B | 201 truncado, ilegível, campos ausentes/owner/itens divergentes: UNCERTAIN, sem limpar/anunciar sucesso |
| US6.3 | FR-025, FR-026 | SC-007 | U,I,B,J | 500 físico desconhecido não vira recusa ou ausência; preservar registro e não repetir |
| US6.4 | FR-013, FR-025, FR-026 | SC-007 | I,B,R | Backend real commita, transporte suprime resposta; UI incerta sem compensação; harness confirma existência independente |
| US6.5 | FR-026, FR-027 | SC-007 | U,I,B,R | Reload/back/login/rede volta/tela remonta:0 POST adicional, aviso e snapshot preservados |
| US6.6 | FR-025, FR-029, FR-030, FR-031 | SC-007, SC-008 | I,B,R,J | Apoio próprio pelo harness com itens iguais/ausentes ou falha não muda incerteza na UI; nenhum GET automático/declaração de correlação; testar guards 008 separadamente |
| US6.7 | FR-019, FR-028 | SC-007 | U,I,B,R | Nova tentativa exige aviso/decisão explícita, owner/linhas/prévia atuais; cancelar mantém sem POST |
| US6.8 | FR-026, FR-028, FR-029, FR-032 | SC-007, SC-008 | U,I,B,R,J | Novo POST válido igual cria outro ID; não reutilizar confirmação nem apagar incerteza anterior |
| US6.9 | FR-018, FR-022, FR-025, FR-029 | SC-004, SC-007 | U,I,B,R | Adiar resposta A, trocar B, montar B; resposta A não confirma B/limpa B; original permanece protegido/incerto se inutilizável |
| US6.10 | FR-018, FR-029, FR-031 | SC-004, SC-007 | U,I,B,R | Sessão guarda incerteza A e login B; nenhum detalhe A em projeção/URLs/logs B, reauth A conserva vínculo |
| US6.11 | FR-020, FR-021, FR-022, FR-029 | SC-007 | U,I,B,R | Mesmo A com carrinho/tentativa posteriores; resultado antigo só do registro antigo, não esvazia ou confirma novo |

## Cobertura transversal e regressões

SC-001 cobre US1.1–8; SC-002 US2.1–9; SC-003 US3.1–7; SC-004 US4.1–12; SC-005 US5.1–6; SC-006 US5.7–9; SC-007 US6.1–11. SC-008 cruza dependências 001–009 e FR-015/019/030–032, sem presumir aprovação por sucesso histórico.

Complementos técnicos aos mesmos critérios, sem acrescentar história/requisito comercial:

- IDs acima de 2^53 e máximo Long, wire inteiro exato, zero/negativos/overflow e nenhum stringify de `BigInt` nativo; catálogo decimal/expoente, preço 0, capacidade decimal19,2 e erro sem arredondamento.
- Snapshot profundo e races: duplo evento no mesmo tick, preflight que termina após mudança de conta/revisão, resposta tardia antes/depois de novo resultado e reload entre intenção gravada/chamada/retorno.
- Storage bloqueado/quota/adulterado/versão incompatível; impedir POST quando não é possível cumprir preservação. Não reduzir/descartar tentativas incertas para liberar espaço silenciosamente.
- Login antigo e novo009 com espaços/Unicode/NUL/CR/LF e sequência literal de barra/u/zeros. Campo comum não decodifica; modo JSON ASCII é explícito, valida gramática integral e decodifica uma vez, sem trim/normalização/truncamento, validação Unicode adicional ou limites cadastrais retroativos. Vetores de string isolados não significam senhas válidas para cadastro/login.
- Distinguir quatro provas dos mesmos FR-015/016/031 e US4.2/4.4, sem acrescentar cenário de negócio: U/I do decodificador/transporte; B de evento sintético/teclado no consumidor; M de clipboard nativo real identificado por SO/formato/browser; R da senha efetivamente recebida e do login Java. Evento sintético com NUL não comprova clipboard nativo íntegro. Para Windows/CF_UNICODETEXT/Chromium, observar a perda como controle negativo e usar a alternativa, nunca inferir recuperação pelo paste.
- No modo alternativo, exercitar NUL inicial/interno/final, CR/LF, espaços e Unicode escapados, aspas/barras, sequência literal e escape que produz barra sem nova decodificação. Rejeitar ausência de aspas, tipo errado, lixo externo/BOM/espaço externo, escape/hexadecimal inválidos ou incompletos antes de chamar login; não limitar a senha resultante por política nova. Troca de modo limpa buffers com aviso, preserva carrinho e nunca envia automaticamente.
- R deve observar no classpath de teste, após desserialização e antes da verificação, igualdade exata da senha recebida com referência transitória em memória; publicar só booleanos/ID neutro do vetor. Sem endpoint novo, logging de payload, spies/asserções que imprimam argumentos, senha/representação/hash/digest em evidências. Login real e controles com senha diferente complementam essa observação; status200 sozinho não substitui a conferência da entrada.
- M de clipboard nativo exige sessão gráfica/permissões e pode requerer execução manual no SO/browser correspondente. Se indisponível, registrar pendência/bloqueio específico; U/B/R sem clipboard real não encerram essa subevidência. [Procedimento](../quickstart.md#provas-específicas-da-entrada-de-senha).
- Raiz e contexto `/api` em navegador e backend reais, proxy preservando URI externa, sem fallback HTML, sem CORS/segurança alterados; erros com path externo correto.
- Contas A/B/ADMIN-only/semroles, expiração e revogação reais; isolamento por ID e sigilo. Não substituir login real por JWT de fixture nas jornadas R.
- WCAG 2.2 AA aplicável: semântica/labels/teclado/status no navegador; foco, contraste,320px,zoom 200% e leitor em inspeção M. Nenhum PASS geral de acessibilidade por screenshot/scan isolado.
- Regressão J: catálogos/detalhes/legados 001/002/006; login 003+D009-01; JSON/guardas/valores/repetição 004; manutenção 005 preservando IV005; ownership 007/008 e pagamento 008; cadastro 009 e sanitização/logging. Não alterar expectativas nem reescrever evidências históricas.

## Fechamento de evidência futuro

Cada resultado deve registrar ID do cenário, camada, teste efetivo, ambiente, SHA/revisão, seleção, exit e relatório. Descobrir identidade e contagem real após autoria; reconciliar ausências, duplicatas, skipped, falhas e interrupções antes de declarar cobertura. Resultado controlado não aprova persistência real; Maven isolado não aprova interface. Windows/H2 e Ubuntu/H2 separados. IV005 permanece EXCEÇÃO DOCUMENTADA, sem PASS estrito; PostgreSQL/produção/crash recovery/commit indeterminado continuam fora da comprovação.

## Critério de aceite C4 para B16 — decisão de 2026-11-12

Decisão explícita de aceite da T038: aplicar a cada contexto, **raiz e `/api`**, na seleção F4 `@focus`.

| Projeto B16 | Evidência necessária para satisfazer C4 |
| --- | --- |
| controlled-chromium | Comprovar que o LF bruto original chegou à validação por valor ou dados do evento e que a aplicação o rejeitou, com erro fixo associado e zero chamadas de login/orders. |
| controlled-firefox | Comprovar que o LF bruto original chegou à validação por valor ou dados do evento e que a aplicação o rejeitou, inclusive quando o evento não for cancelável e o valor nativo divergir; erro fixo associado e zero chamadas de login/orders. |
| controlled-webkit | Pode satisfazer C4 por diagnóstico de fronteira quando a evidência comprovar transformação do vetor com LF pelo caminho de entrada do navegador **antes da validação do consumidor**. Registrar a divergência dos dados observados em `beforeinput` antes dos handlers da aplicação e a ausência do original no valor/dados observados; ausência de LF apenas em `input.value` não basta. Manter sigilo, carrinho e zero chamadas de login/orders. |

O PASS de fronteira do WebKit **não é prova de rejeição do LF bruto pela aplicação**. Registrar separadamente chegada do original, transformação anterior e alcance das asserções de rejeição; não inferir recuperação do LF nem identificar um mecanismo interno de transformação que não tenha sido observado. Se o original chegar ao consumidor, continua sujeito à gramática e à rejeição de representação inválida antes do login.

Esta decisão resolve exclusivamente o alcance de B16 no C4 da T038; não altera FR-015/016/031, a gramática de representação, os modos de entrada ou a implementação. B06 continua uma prova de **colagem sintética**, sem demonstrar clipboard nativo. Permanecem reservados `@cp5` (C5), `@joint6` (C6), entrada efetivamente recebida no Java/login real e clipboard nativo (R/J/M pertinentes). Não aprovar D009-01 end-to-end por status200 controlado nem encerrar integralmente US4/SC-004.
