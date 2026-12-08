# Quickstart — validação futura da Feature 010

Para novas execuções, consulte o [mapa da renomeação técnica](../../docs/renomeacao-tecnica.md). O launcher efetivo do navegador real é `com.rodr1gu3s.ecommerce.config.ConsumerJourneySupportTest`. Os comandos que usam o pacote antigo nas seções de planejamento registram o desenho anterior da feature.

**Estado deste documento**: procedimentos propostos, não executados. Nesta etapa só existem especificação/checklist e artefatos de planejamento. Scripts npm, configuração Playwright e launcher de teste citados abaixo ainda deverão ser implementados e revisados. Não executar agora nem interpretar comandos como resultado aprovado. Não há contagem fixa de testes da 010.

## 1. Pré-requisitos e identificação

- Autorização posterior para implementar/executar. Não trocar branch/seleção ou alterar contratos para acomodar falha.
- Java 21 e Maven Wrapper 3.9.16 do repositório; Node 24.22.1 LTS/npm da distribuição; [baseline e fontes](research.md#r2--versões-e-compatibilidade). Navegadores da versão Playwright fixada no futuro lockfile.
- Windows suportado pela versão do Playwright ou Ubuntu 24.04. Registrar edição/versão do SO real; não presumir suporte oficial a Windows 10. H2 é descartável, sem dados de produção.
- Portas locais 8080/5173 livres, loopback, acesso de rede para download inicial de ferramentas. Sem abrir servidor à rede ou alterar CORS/segurança do backend.
- [Matriz dos 56 cenários](contracts/validation-matrix.md), [consumo](contracts/api-consumption.md), [modelo](data-model.md) e [harness](../../docs/harness.md) disponíveis. Comparar backend vigente, não só metadados históricos.

Em PowerShell, antes de futura execução:

```powershell
$ErrorActionPreference = 'Continue'
$repo010 = Join-Path -Path $env:USERPROFILE -ChildPath 'dscommerce-speckit'
Set-Location -LiteralPath $repo010 -ErrorAction Stop
$global:LASTEXITCODE = $null
git rev-parse --show-toplevel
$gitRootToolExit010 = $LASTEXITCODE
if ($gitRootToolExit010 -isnot [int] -or $gitRootToolExit010 -ne 0) { throw 'Consulta Git falhou ou não forneceu exit numérico' }
$global:LASTEXITCODE = $null
git branch --show-current
$gitBranchToolExit010 = $LASTEXITCODE
if ($gitBranchToolExit010 -isnot [int] -or $gitBranchToolExit010 -ne 0) { throw 'Consulta Git falhou ou não forneceu exit numérico' }
$global:LASTEXITCODE = $null
git rev-parse HEAD
$gitHeadToolExit010 = $LASTEXITCODE
if ($gitHeadToolExit010 -isnot [int] -or $gitHeadToolExit010 -ne 0) { throw 'Consulta Git falhou ou não forneceu exit numérico' }
$global:LASTEXITCODE = $null
git status --short --untracked-files=all
$gitStatusToolExit010 = $LASTEXITCODE
if ($gitStatusToolExit010 -isnot [int] -or $gitStatusToolExit010 -ne 0) { throw 'Consulta Git falhou ou não forneceu exit numérico' }
Get-Content -LiteralPath "$repo010/.specify/feature.json" -ErrorAction Stop
$global:LASTEXITCODE = $null
git rev-parse main
$gitMainToolExit010 = $LASTEXITCODE
if ($gitMainToolExit010 -isnot [int] -or $gitMainToolExit010 -ne 0) { throw 'Consulta Git falhou ou não forneceu exit numérico' }
```

Ponto de autoria deste plano: branch 010, HEAD `be0fa95d8a033c96ba9b2ccd55e0e69d1a21a2a9`, main `6b90e6f44ae2d0f407e7f6efd484a485c560922d`, seleção 010. A futura implementação terá revisão própria: registrar SHA efetivo e diff/arquivos novos, sem alegar testar código futuro pelo SHA antigo. Seleção não comprova branch nem entrega. Preservar alterações preexistentes.

Criar diretório exclusivo de evidência somente na etapa futura autorizada:

```powershell
$run010 = (Get-Date -Format 'yyyyMMddTHHmmss') + '-' + [guid]::NewGuid().ToString('N')
$evidence010 = Join-Path $repo010 "target/feature010-evidence/$run010"
New-Item -ItemType Directory -Path $evidence010 -ErrorAction Stop | Out-Null
```

Registrar versões com exit numérico imediatamente na instrução posterior a cada processo nativo, antes de `Set-Content`, cópia, leitura ou arquivamento. Redirecionamento direto captura stdout/stderr durante o processo; não há pipeline de auxiliares antes da captura. Não converter exit ausente em zero. Exemplo:

```powershell
$global:LASTEXITCODE = $null
& node --version > "$evidence010/node-version.log" 2>&1
$nodeToolExit010 = $LASTEXITCODE
if ($nodeToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/node-version.exit" -Value $nodeToolExit010 -ErrorAction Stop
if ($nodeToolExit010 -ne 0) { throw 'Node indisponível; validação bloqueada' }
```

Aplicar o mesmo procedimento a `npm --version`, `java --version` e `./mvnw.cmd --version`. Não capturar ambiente inteiro, senha, token, segredo ou dump de configuração. Nos trechos de chamada nativa, usar `$ErrorActionPreference = 'Continue'`: no Windows PowerShell 5.1, stderr redirecionado pode virar erro PowerShell, e `Stop` pode impedir a captura após o processo. Antes de cada chamada, limpar deliberadamente `$global:LASTEXITCODE` para `$null`; a instrução seguinte ao retorno copia o valor para a variável da ferramenta. Sem retorno numérico, interromper e registrar falha do runner, nunca reutilizar exit antigo ou fabricar zero. Preparação/gravação por cmdlets usa `-ErrorAction Stop`; falha de log/arquivamento também impede aprovação do runner, independentemente do exit da ferramenta.

Os arquivos de etapa `*.exit` guardam o exit numérico da ferramenta diretamente invocada (npm, Wrapper, Playwright ou Git), identificado por variáveis `*ToolExit010`. O futuro runner/orquestrador tem resultado separado em `runner.exit`: zero somente se ferramentas, descoberta, asserções e preservação de evidências concluírem; falha de preparação/arquivamento exige resultado não zero mesmo se a ferramenta retornou zero. Não copiar o exit do npm/Maven para declarar aprovação do runner nem inventar exit de ferramenta que não iniciou. O processo pai deverá capturar o exit do runner imediatamente após ele terminar, também antes dos auxiliares. Nenhum runner é implementado nesta correção documental.

Fontes: [LASTEXITCODE e processos/scripts](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_automatic_variables#lastexitcode), [preferências e diferenças de stderr nativo desde PowerShell 7.2](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_preference_variables#erroractionpreference) e [Parser.ParseInput](https://learn.microsoft.com/en-us/dotnet/api/system.management.automation.language.parser.parseinput). O ajuste não exige instalar outro runtime; conferência de parser não comprova captura ou redirecionamento em execução.

## 2. Instalação e build futuros do consumidor

Somente depois de package/lockfile/configuração existirem. Sem `npx` que baixe pacote ausente sem controle; instalar pelo lockfile e chamar binário local.

```powershell
Set-Location -LiteralPath "$repo010/frontend" -ErrorAction Stop
$global:LASTEXITCODE = $null
& npm ci > "$evidence010/npm-ci.log" 2>&1
$installToolExit010 = $LASTEXITCODE
if ($installToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/npm-ci.exit" -Value $installToolExit010 -ErrorAction Stop
if ($installToolExit010 -ne 0) { throw 'Instalação falhou; não executar suite' }

$global:LASTEXITCODE = $null
& npm run typecheck > "$evidence010/typecheck.log" 2>&1
$typecheckToolExit010 = $LASTEXITCODE
if ($typecheckToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/typecheck.exit" -Value $typecheckToolExit010 -ErrorAction Stop
if ($typecheckToolExit010 -ne 0) { throw 'Typecheck falhou' }

$global:LASTEXITCODE = $null
& npm run build > "$evidence010/build.log" 2>&1
$buildToolExit010 = $LASTEXITCODE
if ($buildToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/build.exit" -Value $buildToolExit010 -ErrorAction Stop
if ($buildToolExit010 -ne 0) { throw 'Build falhou' }

$global:LASTEXITCODE = $null
& ./node_modules/.bin/playwright.cmd install chromium firefox webkit > "$evidence010/browsers-install.log" 2>&1
$browsersToolExit010 = $LASTEXITCODE
if ($browsersToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/browsers-install.exit" -Value $browsersToolExit010 -ErrorAction Stop
if ($browsersToolExit010 -ne 0) { throw 'Navegadores indisponíveis' }
```

Scripts futuros: `dev` executa `vite`; `preview`, `vite preview`; `typecheck`, `tsc --noEmit`; `build`, `vite build`; `test:unit`/`test:integration`, Vitest em modo run e diretórios próprios; `test:browser:controlled`/`test:browser:real`, Playwright com seleções de projetos disjuntas. Retries 0 e paralelismo do backend real 1 inicialmente para isolar mutações. Não considerar build substituto de typecheck/testes.

## 3. API real e seleção raiz/contexto

Planejar launcher exclusivamente de teste `com.devsuperior.dscommerce.ConsumerJourneyTestApplication` em classpath de teste. Deve iniciar aplicação real, importar apenas fixture necessária e provisionar banco isolado com produtos de 10.00/7.50, dados do filtro e contas A/B/ADMIN-only/semroles. Reutilizar [fixture existente](../../src/test/java/com/devsuperior/dscommerce/fixtures/OrderTestFixture.java); não ativar todas as configurações de injeção de falha nem o relógio fixo de 2030 de `OrderTestConfig`. O emissor JWT usa `Instant.now()`: segurança e emissão devem ter relógios compatíveis. Credenciais sintéticas transitórias vêm do ambiente de teste e não são impressas/persistidas. O launcher ainda não existe; este é contrato de preparação, não endpoint novo.

Em terminal isolado A, futura execução, com `$ErrorActionPreference = 'Continue'` para a chamada nativa e as variáveis de identificação já definidas, escolher um contexto por vez:

```powershell
Set-Location -LiteralPath $repo010 -ErrorAction Stop
$apiContext010 = ''
$env:SERVER_ADDRESS = '127.0.0.1'
$env:SERVER_PORT = '8080'
$env:SPRING_PROFILES_ACTIVE = 'test'
$env:SPRING_DATASOURCE_URL = "jdbc:h2:mem:consumer010-$run010;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
$env:SPRING_JPA_HIBERNATE_DDL_AUTO = 'create-drop'
$env:SPRING_H2_CONSOLE_ENABLED = 'false'
$env:SERVER_SERVLET_CONTEXT_PATH = $apiContext010
$secretBytes010 = New-Object byte[] 32
$rng010 = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng010.GetBytes($secretBytes010)
$rng010.Dispose()
$env:JWT_SECRET_BASE64 = [Convert]::ToBase64String($secretBytes010)
$env:SECURITY_JWT_SECRET_BASE64 = $env:JWT_SECRET_BASE64

$global:LASTEXITCODE = $null
& ./mvnw.cmd --batch-mode --no-transfer-progress test-compile spring-boot:test-run '-Dspring-boot.run.main-class=com.devsuperior.dscommerce.ConsumerJourneyTestApplication' > "$evidence010/backend-root.log" 2>&1
$backendToolExit010 = $LASTEXITCODE
if ($backendToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/backend-root.exit" -Value $backendToolExit010 -ErrorAction Stop
```

Launcher bloqueia terminal até encerrar. Se interrupção do terminal impedir captura do exit, registrar a interrupção/exit indisponível; nunca inventar zero. Não habilitar HTTP/body/securityDEBUG, logger de ambiente ou SQL com dados sensíveis. O programa de teste deve recusar banco não descartável e bind não loopback. Verificar prontidão por GET catálogo no contexto escolhido, não por token/segredo no console. Login do navegador é real: não substituir por token da fixture.

Em terminal B, configurar `$ErrorActionPreference = 'Continue'` para chamadas nativas e repetir apenas valores não secretos de identificação (`repo010`, `run010`, `evidence010`, `apiContext010`) registrados para a execução, sem gerar outro runId por engano:

```powershell
Set-Location -LiteralPath "$repo010/frontend" -ErrorAction Stop
$env:API_PROXY_TARGET = 'http://127.0.0.1:8080'
$env:VITE_API_CONTEXT = $apiContext010
$global:LASTEXITCODE = $null
& npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
$devToolExit010 = $LASTEXITCODE
if ($devToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/dev-root.exit" -Value $devToolExit010 -ErrorAction Stop
```

Abrir `http://127.0.0.1:5173/#/catalog`. Proxy configurado conforme [consumo](contracts/api-consumption.md), sem rewrite/contexto duplicado ou CORS novo. Verificar erro de API como JSON, jamais HTML de fallback. Para conferir o build local, encerrar dev antes e usar `preview.proxy` explícito:

```powershell
$global:LASTEXITCODE = $null
& npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
$previewToolExit010 = $LASTEXITCODE
if ($previewToolExit010 -isnot [int]) { throw 'Exit numérico do preview indisponível' }
Set-Content -LiteralPath "$evidence010/preview-root.exit" -Value $previewToolExit010 -ErrorAction Stop
```

Preview é serviço local de verificação, sem comprovar hospedagem de produção. Seu exit após encerramento é separado do resultado da suíte/runner.

Depois de encerrar graciosamente e preservar relatórios da variante raiz, repetir com `$apiContext010 = '/api'`, novo banco/runId e logs separados. Backend recebe `/api/products`, `/api/login`, `/api/orders`; target continua só origem. Browser aponta a mesma rota de UI e API context muda explicitamente nos dois processos. Não repetir POST para descobrir qual contexto funciona. Teste de caminhos reais deve conferir também `path` externo nos erros.

Se iniciar serviço em background futuramente, usar `Start-Process -WindowStyle Hidden`, registrar PID próprio e redirecionar logs sanitizados. Encerrar apenas processos criados pela execução. Não procurar/matar indiscriminadamente Java/Node ou serviços alheios. Exit do serviço encerrado e exit da suíte são registros distintos.

## 4. Seleções de validação e captura

### Regras e integração controlada

Em terminal de execução, com futuro `frontend` existente:

```powershell
Set-Location -LiteralPath "$repo010/frontend" -ErrorAction Stop
$global:LASTEXITCODE = $null
& npm run test:unit -- --reporter=json "--outputFile=$evidence010/unit.json" > "$evidence010/unit.log" 2>&1
$unitToolExit010 = $LASTEXITCODE
if ($unitToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/unit.exit" -Value $unitToolExit010 -ErrorAction Stop
if ($unitToolExit010 -ne 0) { throw 'Testes de regras falharam; preservar evidências e diagnosticar antes de ampliar execução' }

$global:LASTEXITCODE = $null
& npm run test:integration -- --reporter=json "--outputFile=$evidence010/integration.json" > "$evidence010/integration.log" 2>&1
$integrationToolExit010 = $LASTEXITCODE
if ($integrationToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/integration.exit" -Value $integrationToolExit010 -ErrorAction Stop
if ($integrationToolExit010 -ne 0) { throw 'Integração falhou; preservar evidências e diagnosticar antes de ampliar execução' }
```

Selecionar diretórios disjuntos; nomes dos testes incluem IDs US correspondentes. Se falhar, preservar evidência e diagnosticar antes de ampliar execução. Não publicar assertion diffs com segredo: casos sensíveis comparam resultado booleano/bytes iguais sem imprimir operandos.

### Navegador com API controlada

Futura configuração fornece projetos `controlled-chromium`, `controlled-firefox`, `controlled-webkit`, match exclusivo de `tests/browser-controlled`. Suíte inicia Vite controlado em porta definida; não reutiliza servidor desconhecido. Interceptação Playwright fornece atrasos, falhas, 201 malformado, leituras fora de ordem e valores-limite. [Matriz](contracts/validation-matrix.md) define os oráculos, inclusive chamadas adicionais iguais a 0.

```powershell
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = "$evidence010/browser-controlled.json"
$global:LASTEXITCODE = $null
& npm run test:browser:controlled -- --reporter=json "--output=$evidence010/browser-controlled-artifacts" > "$evidence010/browser-controlled.log" 2>&1
$controlledToolExit010 = $LASTEXITCODE
if ($controlledToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/browser-controlled.exit" -Value $controlledToolExit010 -ErrorAction Stop
if ($controlledToolExit010 -ne 0) { throw 'Navegador controlado falhou; preservar evidências e diagnosticar antes de ampliar execução' }
```

Dados são sintéticos e identificados. Mesmo assim, evidências são minimizadas e não incluem segredos de teste reutilizáveis. Traces só se explicitamente seguros; ausência de captura é o default também nesta suíte.

### Navegador com backend real

Projetos futuros `real-chromium`, `real-firefox`, `real-webkit`, match exclusivo de `tests/browser-real`, usam Java/H2 de teste, sem substituir login/registro por mocks. Configuração aceita `CONSUMER_API_CONTEXT` e `CONSUMER_BASE_URL` do ambiente de execução; validar igualdade com os processos preparados.

```powershell
$env:CONSUMER_BASE_URL = 'http://127.0.0.1:5173'
$env:CONSUMER_API_CONTEXT = $apiContext010
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = "$evidence010/browser-real.json"
$global:LASTEXITCODE = $null
& npm run test:browser:real -- --reporter=json "--output=$evidence010/browser-real-artifacts" > "$evidence010/browser-real.log" 2>&1
$realToolExit010 = $LASTEXITCODE
if ($realToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/browser-real.exit" -Value $realToolExit010 -ErrorAction Stop
if ($realToolExit010 -ne 0) { throw 'Navegador real falhou; preservar evidências e diagnosticar antes de ampliar execução' }
```

Sem HAR/trace/vídeo/screenshots/storageState ou report de request/response de login/Authorization. Assertions não devem anexar formulário/DOM contendo senha. Limpar memória de segredo após uso; não exportar tokens. Reportar somente resultados/identificadores necessários e sanitizados.

Percursos mínimos de R: público→carrinho→login A→prévia→201→confirmação; ADMIN-only para si; A/B, saída/troca, reload sem token, nova compra já autenticada, expiração/reauth A, revogação, preço atualizado e corrida de indisponibilidade. Comprovar persistência por leitura independente no harness, sem inferir pela UI. Para resposta perdida pós-commit, controle de transporte do teste suprime retorno real e harness observa pedido; consumidor permanece incerto. Não afirmar teste de commit indeterminado/crash recovery. Consulta própria no harness com itens iguais/ausentes não resolve incerteza na UI nem justifica tela de histórico.

Fixtures sensíveis/limites, alteração de preço/roles e TTL curta são exclusivamente do processo/banco de teste. Para expiração real, iniciar uma variante isolada com `SECURITY_JWT_TTL=PT2S`, autenticar e esperar ultrapassar `exp` com margem limitada registrada; confirmar login novamente como o mesmo titular. Não importar relógio de 2030 nem simular assinatura como substituto desse percurso. Nunca executar em produção, ampliar API ou alterar defaults de segurança. Separar cada variante/contexto/expiração em execução identificada; sem reexecução automática após falha e sem retry de teste que crie pedido.

### Provas específicas da entrada de senha

Desdobramentos técnicos de US4.2/4.4 e FR-015/016/031, sem novos cenários de negócio. Aplicar a [gramática normativa do consumidor](contracts/api-consumption.md#entrada-alternativa-de-senha). Usar somente contas/segredos sintéticos descartáveis, com referência esperada em memória; não escrever senha, representação, hash ou digest em código de evidência, console, relatório, trace/HAR ou capturas. Referenciar vetores por IDs neutros e registrar apenas metadados não sensíveis e booleanos.

| Subprova futura | Procedimento e limite | Oráculo |
| --- | --- | --- |
| Clipboard nativo real — M | Em sessão gráfica identificada de Windows/browser, preparar o vetor fora do DOM e transferi-lo como CF_UNICODETEXT; focar o campo e usar colagem real. Ambiente descartável sem histórico/sincronização de clipboard. Não usar dispatchEvent ou preenchimento programático como substituto. | Comparar origem e sequência recebida apenas em memória. NUL inicial/interno/final pode truncar antes do paste; registrar perda como controle negativo, sem afirmar recuperação. Repetir separadamente com representação ASCII, quando usado clipboard. |
| Evento sintético — B | Fornecer DataTransfer/ClipboardEvent sintético ao consumidor com sequência conhecida. | Verificar tratamento da sequência efetivamente recebida e ausência de exposição/reenvio. Não concluir comportamento do SO/clipboard real. |
| Entrada alternativa no consumidor — U/I/B | Ativar modo JSON ASCII explicitamente e informar a representação por teclado, sem clipboard. Exercitar NUL, CR/LF, Unicode, espaços e barras; repetir caracteres literais no campo comum e variantes inválidas. | Decodificação única e igualdade exata do buffer/JSON de saída com referência em memória; comum continua literal, inválido faz zero chamadas de login, erro/troca de modo preserva carrinho e não confirma pedido. |
| Senha recebida pelo Java — R | Login real em H2 isolado, com credenciais registradas pela política vigente. Observação somente no classpath de teste após desserialização e antes da verificação, sem alterar produção ou expor endpoint. | Comparar unidades da senha recebida com referência transitória, emitir somente booleano/ID neutro. Conferir também autenticação e controles de senha diferente; status200 sozinho não comprova entrada exata. |

Para a prova nativa, registrar SO, browser/versão, formato, origem da preparação, modo de entrada e procedimento, sem conteúdo. Se o clipboard nativo, a sessão gráfica ou as permissões não estiverem disponíveis na automação, executar manualmente no ambiente correspondente e anexar apenas resultado sanitizado. Se não puder ser realizado, marcar essa subprova como pendente/bloqueada; não substituí-la por evento sintético ou inferir o resultado de Ubuntu/headless para Windows. Limpar o clipboard de teste no encerramento sem prometer apagamento físico de cópias externas.

Na alternativa, diferenciar NUL real dos seis caracteres literais de barra/u/zeros e do escape que gera uma barra seguida de texto; jamais decodificar novamente o resultado. Exercitar representações com/sem aspas, escape desconhecido, hexadecimal incompleto/inválido, espaço/BOM/conteúdo externo e caracteres literais fora da gramática: rejeição antes do login sem ecoar entrada ou exceção. Gramática válida não substitui domínio A/B do servidor; não impor limite cadastral ou validação Unicode retroativa.

Provas de equivalência devem observar, separadamente, a referência da fixture, texto recebido do clipboard quando houver, buffer resultante do modo consumidor, serialização do login e senha desserializada no backend. Não anexar esses valores, diferenças de assertion, payloads ou headers às evidências. Observadores de teste mantêm dados só em memória e reportam igualdade como booleano, inclusive em falha, sem dumps de argumentos. Usar a mesma matriz de identificação de camada/revisão/exit do restante do quickstart.

Essas provas são procedimentos futuros, não execução desta correção. A via alternativa não amplia backend, D009-01 ou domínio do login, e não recupera perdas já sofridas pelo campo comum.

### Regressão Java

Separada dos resultados UI, na raiz e com relatórios por execução:

```powershell
Set-Location -LiteralPath $repo010 -ErrorAction Stop
$global:LASTEXITCODE = $null
& ./mvnw.cmd --batch-mode --no-transfer-progress "-Dsurefire.reportNameSuffix=$run010" test > "$evidence010/maven-test.log" 2>&1
$mavenToolExit010 = $LASTEXITCODE
if ($mavenToolExit010 -isnot [int]) { throw 'Exit numérico da ferramenta indisponível; não registrar zero' }
Set-Content -LiteralPath "$evidence010/maven-test.exit" -Value $mavenToolExit010 -ErrorAction Stop
if ($mavenToolExit010 -ne 0) { throw 'Maven falhou; preservar evidências e diagnosticar antes de ampliar execução' }
```

Preservar primeiro relatórios preexistentes, sem apagá-los para facilitar contagem. Sufixo identifica saídas novas; copiar somente XML/TXT da execução para seu diretório antes de outro comando que possa sobrescrevê-las. Confirmar suporte/parâmetro no plugin efetivo ([Surefire](https://maven.apache.org/surefire/maven-surefire-plugin/test-mojo.html#reportNameSuffix)). Não atribuir todos os arquivos de `target/surefire-reports` à última execução por presença apenas. Testes 010 não mudam expectativas 001–009 nem regularizam IV005.

## 5. Reconciliação, inspeção e evidências

Após autoria, descobrir testes/identidades das seleções configuradas; registrar inventário antes da execução. Conferir relatórios contra descoberta e IDs da matriz, incluindo classe/método ou arquivo/título/projeto/browser, casos parametrizados, falhas, erros, skipped e ausências/duplicatas. Exit 0 sozinho não prova que seleção encontrou os testes. Uma suíte sem testes ou interrompida não fecha gate.

Preservar console e relatórios de cada camada/contexto em diretório exclusivo; manifestar SHA256, tamanhos e identidade dos arquivos depois de concluir gravação. Não fixar 7330, 56 ou outro número como resultado esperado antes de descoberta: 56 é número de cenários da spec, não quantidade de testes. Não somar métricas Vitest/Playwright/Surefire como se fossem a mesma identidade. Arquivos sem segredo e digests podem ser publicados; varrer segredos sem imprimi-los e bloquear publicação se presentes.

Inspecionar manualmente teclado, foco, avisos de descarte, textos de incerteza, viewport 320px/zoom 200%, tela larga e leitor. Registrar navegador/SO/procedimento e resultado; não chamar emulação de dispositivo real. Registrar impossibilidade de restore/duplicação extraordinária como limite previsto, sem falsificar teste de fechamento normal.

## 6. CI futura e encerramento

Em Ubuntu, usar `./mvnw` e `./node_modules/.bin/playwright` sem `.cmd`, conforme permissão executável já registrada no harness; não alterar essa permissão nesta etapa. Instalar dependências de sistema dos browsers apenas no job futuro autorizado (`playwright install --with-deps chromium firefox webkit`). Usar mesmas seleções, contexto, banco isolado e relatórios. Exemplo Bash futuro para preservar exit do comando e falha de captura separadamente:

```bash
set -o pipefail
set +e
./mvnw --batch-mode --no-transfer-progress test 2>&1 | tee "$evidence010/maven-test.log"
statuses010=("${PIPESTATUS[@]}")
printf '%s\n' "${statuses010[0]}" > "$evidence010/maven-test.exit"
printf '%s\n' "${statuses010[1]}" > "$evidence010/maven-log.exit"
if [ "${statuses010[0]}" -ne 0 ] || [ "${statuses010[1]}" -ne 0 ]; then exit 1; fi
```

O job futuro deve definir `evidence010` previamente em caminho exclusivo, verificar criação/escrita dos arquivos e preservar relatórios mesmo em falha. Para múltiplas execuções Maven, aplicar também o sufixo por run descrito acima. Exemplo não autoriza rodar workflows agora.

Desenho futuro: manter [job Maven vigente](../../.github/workflows/ci.yml); acrescentar jobs separados do consumidor com Node fixado, `npm ci`, typecheck/build, U/I, B e R com Java 21/H2, browsers compatíveis e retries 0. Upload de relatórios sanitizados também em falha, nomes por job/contexto/run e retenção 14 dias, sem converter upload em aprovação. Evitar execução duplicada quando CI automática já cobre revisão.

Registrar evento/tentativa/runURL/checkout efetivo; em PR conferir merge temporário e pais, em push conferir SHA exato. Histórico 009 não aprova 010; nenhuma execução foi disparada neste planejamento. Windows/H2 e Ubuntu/H2 são evidências separadas. PostgreSQL, produção, crash recovery e commit indeterminado fora da comprovação; IV005 permanece EXCEÇÃO DOCUMENTADA, sem PASS estrito, e D009-01 vigente.

Ao terminar execução futura: preservar relatórios antes de encerrar recursos próprios; remover segredo do ambiente descartável sem logs e sem sobrescrever ambiente alheio. Capturar novamente branch/HEAD/seleção/status e comparar com início. Não incluir evidência, dependência ou arquivo gerado no Git por conveniência. Neste planejamento nenhum desses comandos de aplicação foi executado.

## Conferência documental dos dois P2

Nesta correção, os oito artefatos foram lidos e seus blocos marcados `powershell` submetidos a `System.Management.Automation.Language.Parser.ParseInput`, no Windows PowerShell 5.1.19041.7802. O conteúdo dos blocos/ASTs não foi invocado. Na entrada recebida, foram analisados dez blocos; oito apresentaram 39 diagnósticos. Após a correção e inclusão do procedimento explícito de preview, onze blocos tiveram zero erros sintáticos. Isso é conferência de sintaxe documental, não PASS executável ou funcional.

A inspeção das dezoito invocações documentadas de processos confirmou captura de `$LASTEXITCODE` na instrução seguinte, com variável válida e verificação de tipo numérico antes de gravar evidência; ferramentas e runner têm resultados distintos. O parser não comprova binding de parâmetros, existência dos futuros scripts, flags das versões instaladas, instalação, build, testes, redirecionamento em execução ou preservação real dos relatórios. Nenhum comando desses procedimentos foi executado nesta etapa.

O segundo P2 foi tratado no desenho por entrada JSON ASCII explícita, gramática e decodificação única, sem depender de clipboard com NUL. Permanecem futuras as provas de U/I/B/R e de clipboard nativo M descritas acima. Teste/evento sintético não substitui a prova nativa; indisponibilidade do ambiente correspondente deve ser registrada como pendência. A correção não amplia o login/D009-01 nem regulariza IV005.

## T001 em 2026-11-01

**Estado: BLOQUEADA; T001 permanece aberta.** Esta seção registra somente o inventário autorizado de T001, sem dependências, na revisão `365fbe3cbfb7222057b6a71738a023829ee1d285`. Não altera o caráter proposto dos procedimentos anteriores. A tabela planejado/observado e a decisão também constam de [execution.md](execution.md), entrega indicada pela tarefa.

Estado inicial confirmado: raiz `%USERPROFILE%/dscommerce-speckit`, branch real `010-jornada-consumidora`, HEAD acima, seleção local `specs/010-jornada-consumidora`, Git limpo e índice vazio. `main` permaneceu em `6b90e6f44ae2d0f407e7f6efd484a485c560922d`. O único checklist da feature, [requirements.md](checklists/requirements.md), tem 16 itens marcados e nenhum aberto: gate documental atendido, sem aprovação funcional da interface.

### Comandos e resultados observados

Consultas executadas na raiz; nenhum processo de versão foi substituído por instalação, build ou teste. O diretório exclusivo desta execução é `target/feature010-evidence/20261101T060804-T001-59a9c4e60e6f42b6a40b02fd65810df5/T001/`, ignorado pelo Git. Foram preservados somente registros novos dessa execução, sem inventariar/copiar relatórios históricos de `target/`.

| Comando ou consulta executada | Resultado observado | Exit disponível |
| --- | --- | --- |
| `git rev-parse --show-toplevel` | Raiz solicitada | 0 |
| `git branch --show-current` | `010-jornada-consumidora` | 0 |
| `git rev-parse HEAD` | `365fbe3cbfb7222057b6a71738a023829ee1d285` | 0 |
| `git status --short --untracked-files=all` | Sem saída no início | 0 |
| `git rev-parse refs/heads/main` | `6b90e6f44ae2d0f407e7f6efd484a485c560922d` | 0 |
| `git diff --cached --name-only` | Sem saída; nada staged | Exit individual não capturado na consulta inicial; não se atribui zero por inferência |
| `Get-Content -LiteralPath '.specify/feature.json' -Raw` | Feature 010 selecionada | Cmdlet; sem exit nativo |
| `Get-Command -Name node.exe,npm.cmd,java.exe,javac.exe -CommandType Application` (consultas individuais com `-ErrorAction SilentlyContinue`) | `java.exe` e `javac.exe` em `C:/Program Files/Zulu/zulu-21/bin/`; Node/npm não localizados no PATH | Cmdlet; sem exit nativo |
| `Get-Command -Name node,npm -All -ErrorAction SilentlyContinue` | Nenhuma resolução alternativa por esses nomes | Cmdlet; sem exit nativo |
| `java.exe --version`, pelo caminho encontrado | OpenJDK/Zulu `21.0.12.1`, build `21.0.12.1+1-LTS`, 64 bits | 0 |
| `javac.exe --version`, pelo caminho encontrado | `javac 21.0.12.1`; JDK encontrado, sem compilação | 0 |
| `./mvnw.cmd --version` | Maven `3.9.16`, Java `21.0.12.1`/Azul; somente identificação da ferramenta | 0 |
| Leitura de `pom.xml` e `.mvn/wrapper/maven-wrapper.properties` | Java 21/Spring Boot 3.3.4 declarados; Wrapper 3.3.4 e distribuição Maven 3.9.16 fixada | Leitura; sem exit de aplicação |
| `Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'` e `$PSVersionTable.PSVersion` | Windows 10 Home Single Language 22H2, build `19045.7807`, x64; Windows PowerShell `5.1.19041.7802` | Cmdlets/expressões; sem exit nativo |
| `Get-NetTCPConnection -State Listen`, filtrado por `LocalPort` 8080/5173 | Nenhum listener nessas portas; zero erros do cmdlet, observado em `2026-11-01T06:08:20.6144994-03:00` | Cmdlet; sem exit nativo |

`node --version` e `npm --version` **não foram iniciados**, pois não houve resolução dos comandos; seus exits são indisponíveis, não zero. A ausência no PATH não demonstra ausência de instalação fora dele. Nenhuma busca extensa por outras instalações foi feita.

Antes de chamar o Wrapper, foram lidas suas regras de cache e conferida a existência de `%USERPROFILE%/.m2/wrapper/dists/apache-maven-3.9.16/0daed3be3ebd1c706f0e69e8b07c6b73f5cc4ea3dfce72a8d0ec2e849ca2ddb0/bin/mvn.cmd`. `MAVEN_USER_HOME` e `MVNW_REPOURL` não estavam definidos. O Wrapper reutilizou essa distribuição: não houve download/instalação, geração do Wrapper ou novo cálculo de checksum do ZIP. O hash do diretório deriva da URL, não constitui nova prova de integridade da distribuição.

As chamadas nativas de Git preservadas e de versão limparam `$global:LASTEXITCODE` antes da chamada e copiaram-no na instrução imediatamente posterior, validando o tipo inteiro antes de gravar `*.exit`. Não há runner T003 nesta etapa; não se inventou `runner.exit`, exit de ferramenta não iniciada ou resultado de suíte. Para PowerShell/cmdlets, conclusão da consulta e HTTP status são registrados separadamente dos exits nativos. A consulta de listeners não reserva portas, testa bind, identifica prontidão de serviço ou garante disponibilidade futura.

### Disponibilidade e compatibilidade documental das versões planejadas

Foram feitas consultas GET públicas com `Invoke-WebRequest -UseBasicParsing -Method Get -TimeoutSec 12`, seguidas de `ConvertFrom-Json` para metadados; sem autenticação, `npm view`, pacote baixado para instalação ou execução de código remoto. Os oito endpoints abaixo responderam HTTP 200 e informaram o nome/versão exatos em 2026-11-01. HTTP 200 não é exit nativo nem prova de funcionamento conjunto.

| Pacote planejado / fonte consultada | Restrição central informada pelo metadado |
| --- | --- |
| [React 19.3.1](https://registry.npmjs.org/react/19.3.1) | Node `>=0.10.0` |
| [React DOM 19.3.1](https://registry.npmjs.org/react-dom/19.3.1) | Peer React `^19.3.1` |
| [TypeScript 7.0.2](https://registry.npmjs.org/typescript/7.0.2) | Node `>=16.20.0` |
| [Vite 8.3.5](https://registry.npmjs.org/vite/8.3.5) | Node `^20.19.0 \|\| >=22.12.0` |
| [Plugin React 6.1.2](https://registry.npmjs.org/@vitejs/plugin-react/6.1.2) | Node `^20.19.0 \|\| >=22.12.0`; peer Vite `^8.0.0` |
| [Vitest 5.0.5](https://registry.npmjs.org/vitest/5.0.5) | Node `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0`; peer Vite inclui `^8.0.0` |
| [Playwright Test 1.64.1](https://registry.npmjs.org/@playwright/test/1.64.1) | Node `>=20` |
| [lossless-json 4.3.3](https://registry.npmjs.org/lossless-json/4.3.3) | MIT; sem `engines` declarado na resposta |

A [release oficial Node 24.22.1 LTS](https://nodejs.org/en/blog/release/v24.22.1/) foi consultada. GET em [dist/index.json](https://nodejs.org/dist/index.json) respondeu HTTP 200: o registro exato `v24.22.1` identifica LTS Krypton e npm distribuído `11.19.1`. Essa é a versão **declarada na distribuição**, não npm observado nesta máquina. A primeira seleção do índice em PowerShell 5.1 reteve arrays em `metadata-node.json`; a seleção escalar foi corrigida localmente em `metadata-node-selected.json`, sem nova requisição, preservando o intermediário e sem usá-lo como resultado escalar. Não se escolheu outra versão de Node/npm.

Inferência documental limitada: Node 24.22.1, React/DOM 19.3.1 e Vite 8.3.5 planejados satisfazem as restrições centrais de engines/peers listadas. Não foi resolvido o grafo completo, peers opcionais/transitivos ou tipos React; não há lockfile, instalação ou compatibilidade binária comprovada. A ferramenta de navegação não abriu os endpoints React/TypeScript; as consultas HTTP diretas acima forneceram os metadados, sem interpretar aquela falha como pacote inexistente.

Para plataforma, GET na [documentação atual de requisitos Playwright](https://playwright.dev/docs/intro#system-requirements) respondeu HTTP 200 e lista Windows 11+, Windows Server 2019+ ou WSL. O Windows 10 local não é uma dessas plataformas. A tentativa de ler `https://raw.githubusercontent.com/microsoft/playwright/v1.64.1/docs/src/intro.md` falhou: o cmdlet registrou `System.Net.WebException` sem status preservado; a ferramenta de navegação informou HTTP 404. Não se atribui esse 404 ao cmdlet nem se deduz inexistência do pacote 1.64.1, cujo metadado respondeu 200. A documentação atual não substitui comprovação de suporte da tag exata nem uma execução nessa máquina; nenhuma execução de Playwright/browser, WSL ou Ubuntu foi feita.

### Decisão, impedimentos e limites

**Não prosseguir para T002.** Node 24.22.1/npm não estão disponíveis pelos comandos esperados no ambiente atual; seu uso local não pôde ser conferido. A plataforma local também não corresponde à lista Windows atual do Playwright, e o suporte da versão fixada no Windows 10 não foi comprovado. Esses impedimentos mantêm T001 aberta, conforme a instrução desta execução. Uma retomada exige disponibilização autorizada das ferramentas planejadas e ambiente suportado/decisão explícita sobre plataforma, com nova verificação pertinente; nenhuma instalação ou mudança de versão foi feita agora.

O que foi comprovado por execução restringe-se a identificação de Java/javac e Maven pelo Wrapper usando Java 21. Spring Boot 3.3.4 foi conferido no POM; não foi iniciado/compilado. Não foram executados build, testes, serviços, acesso à API, instalação de Node/npm/dependências/browsers ou criação de `frontend/`. As evidências históricas Windows/H2 e Ubuntu/H2 do [harness](../../docs/harness.md) permanecem históricas: não aprovam a interface 010 ou esta revisão por consequência.

O script normal de pré-requisitos da skill foi apenas lido, pois chama resolução que pode persistir seleção; paths/T001/checklist foram conferidos diretamente, preservando `.specify/feature.json`. A inicialização de ignore/estrutura sugerida pela skill não foi aplicada, por pertencer a tarefas posteriores e prevalecer o recorte explícito T001. Não existe `.specify/extensions.yml`, portanto não há hooks antes/depois a executar. O manifesto local cobre somente os arquivos dessa execução, sem revisão de relatórios antigos ou arquivamento em massa. D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — permanecem preservados; nenhuma prova de PostgreSQL/produção/crash recovery/commit indeterminado foi produzida.

Conferência de entrega: diff do quickstart revisado integralmente, somente acréscimo desta seção; novo `execution.md` lido diretamente, incluindo referências/links/whitespace, pois não aparece no diff comum. `git diff --check` retornou 0; busca textual de espaços/tabs no fim de linha do arquivo novo não encontrou ocorrências. A conferência final de raiz/branch/HEAD/main, `git diff --cached --name-only`, `git diff --name-only` e `git status --short --untracked-files=all` capturou exits 0: índice vazio, apenas `quickstart.md` modificado e `execution.md` não rastreado. Branch, HEAD, main e seleção permaneceram iguais ao início; `tasks.md` está inalterado, com as 67 tarefas abertas. Esses resultados são de revisão documental/Git, não de build/testes ou validação funcional.

## Diagnóstico complementar dos impedimentos T001 em 2026-11-01

**T001 continua aberta e bloqueada; somente diagnóstico.** Estado recebido confirmado na raiz `%USERPROFILE%/dscommerce-speckit`, branch `010-jornada-consumidora`, HEAD `365fbe3cbfb7222057b6a71738a023829ee1d285`, seleção 010 e main `6b90e6f44ae2d0f407e7f6efd484a485c560922d`: `quickstart.md` modificado, `execution.md` não rastreado e nada staged. O conteúdo anterior foi preservado. A evidência complementar está em `target/feature010-evidence/20261101T061719-T001-diagnostic/`, sem substituir os registros da primeira execução.

### Identificação efetiva do Windows

Foram confrontados `Get-CimInstance -ClassName Win32_OperatingSystem`, a chave `HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion` por `Get-ItemProperty` e `VersionInfo` do arquivo conhecido `%windir%/System32/ntoskrnl.exe`, sem executar ou compilar código auxiliar.

| Fonte | Resultado observado |
| --- | --- |
| CIM | Caption `Microsoft Windows 10 Home Single Language`; Version `10.0.19045`; BuildNumber `19045`; OSArchitecture `64 bits`; SKU `100`; ProductType `1` |
| Registro | ProductName `Windows 10 Home Single Language`; EditionID `CoreSingleLanguage`; DisplayVersion `22H2`; CurrentBuild/CurrentBuildNumber `19045`; UBR `7807` |
| Arquivo do kernel | ProductVersion `10.0.19041.7802`; BuildLabEx do registro `19041.1.amd64fre.vb_release.191206-1406`, registrados como dados de componente/base, sem substituírem a identificação efetiva do SO |

Conclusão cruzada: **Windows 10 Home Single Language, versão 22H2, build 19045.7807, x64**. A [tabela oficial Microsoft de versões Windows 10](https://learn.microsoft.com/en-us/windows/release-health/release-information) associa a família 19045 à 22H2 e inclui a revisão 19045.7807. Não se concluiu Windows 10 apenas pelo número de família `10.0` de um runtime, nem se deduziu Windows 11 pelo número de versão de um componente. As consultas são cmdlets/leitura de arquivo: não possuem exit nativo individual; seus resultados foram preservados em `windows.json`.

### Busca direcionada de Node/npm fora do PATH

Sem varrer discos, alterar variáveis ou iniciar instaladores, foram usados `Test-Path`/`Join-Path` nos seguintes candidatos conhecidos, sem recursão:

- `%ProgramFiles%/nodejs`, `%ProgramFiles(x86)%/nodejs`, `%LOCALAPPDATA%/Programs/nodejs`, `%LOCALAPPDATA%/nodejs` e `%APPDATA%/npm`;
- `%APPDATA%/nvm`, `%LOCALAPPDATA%/nvm`, `C:/nvm4w`, `%LOCALAPPDATA%/Volta/tools/image/node`, `%USERPROFILE%/.volta/tools/image/node`, `%LOCALAPPDATA%/fnm/node-versions` e `%APPDATA%/fnm/node-versions`;
- `%USERPROFILE%/scoop/apps/nodejs/current`, `%USERPROFILE%/scoop/apps/nodejs-lts/current` e os arquivos `node.exe`/`npm.cmd` em `%LOCALAPPDATA%/Microsoft/WinGet/Links`.

Nenhum candidato foi encontrado. Foram verificadas também as variáveis de processo `NVM_HOME`, `NVM_SYMLINK`, `VOLTA_HOME` e `FNM_DIR`; não forneceram candidato adicional. As chaves específicas `HKLM:\SOFTWARE\Node.js`, `HKLM:\SOFTWARE\WOW6432Node\Node.js` e `HKCU:\SOFTWARE\Node.js` não existem. A leitura de um nível das chaves Uninstall de HKLM, WOW6432Node e HKCU, filtrando nomes Node.js/NVM/Volta/Fast Node Manager antes de registrar, não encontrou instalações correspondentes. Nenhum inventário de outros programas foi publicado.

As entradas de PATH de processo, usuário e máquina foram somente lidas e filtradas por `nodejs|nvm|fnm|volta`: não houve entrada relacionada. Resultados em `node-targets.json`, `node-registry.json` e `node-additional.json`. Essas leituras não têm exit nativo individual. Não foi encontrado executável para invocar por caminho absoluto; nenhum comando Node/npm ou ajuste de PATH foi executado. O resultado sustenta **instalação não encontrada nos locais e registros examinados**, sem provar ausência de uma cópia portátil em diretório arbitrário fora desse recorte.

### Versões exigidas e compatibilidade documental reutilizada

O [planejamento](research.md#r2--versões-e-compatibilidade) fixa **Node 24.22.1 LTS** e determina usar o **npm distribuído com esse Node**, sem pin independente de npm. O registro exato do [índice oficial Node](https://nodejs.org/dist/index.json) já preservado em `metadata-node-selected.json` informa npm **11.19.1** para essa distribuição. Não se propõe atualizar npm separadamente ou usar outra versão de Node.

Foram relidos somente os metadados sanitizados da primeira execução, sem repetir consultas HTTP aos pacotes: React 19.3.1 exige Node >=0.10.0; TypeScript 7.0.2 exige >=16.20.0; Vite 8.3.5 e plugin React 6.1.2 aceitam Node >=22.12.0 nessa alternativa de suas engines; Vitest 5.0.5 aceita a linha 24.x; Playwright Test 1.64.1 exige Node >=20. React DOM 19.3.1 aceita o React planejado; o plugin e Vitest aceitam o Vite planejado; lossless-json 4.3.3 não declara engines no metadado recebido. **Inferência:** Node 24.22.1 satisfaz esses requisitos centrais declarados. Isso não resolve peers/transitivos/tipos nem comprova instalação, execução conjunta ou browsers. Java/Maven, portas e metadados de disponibilidade não foram reexecutados; os respectivos resultados anteriores continuam com seu alcance original.

### Suporte da versão fixada do Playwright

Foi consultado o [documento oficial `docs/src/intro-js.md` na tag v1.64.1](https://github.com/microsoft/playwright/blob/v1.64.1/docs/src/intro-js.md#system-requirements), também por GET direto do [raw da mesma tag](https://raw.githubusercontent.com/microsoft/playwright/v1.64.1/docs/src/intro-js.md), que respondeu **HTTP 200**. O resultado está em `playwright-1.64.1-platform.json`; HTTP status não é exit nativo. A nova consulta se justifica por resolver a lacuna de versão/plataforma da primeira execução, sem instalar Playwright.

O documento dessa versão lista Windows a partir de 11, Windows Server a partir de 2019 ou WSL; para Linux inclui Ubuntu 24.04 em x86-64/arm64. Assim, **Windows 10 nativo está fora do suporte documentado do Playwright 1.64.1**. Esta conclusão usa a tag fixada, não somente a página da versão mais recente. O README genérico declarar suporte a Windows não substitui o requisito específico de versão do SO. Isso confirma a divergência de suporte documentado, mas não demonstra que toda chamada falharia nesse computador: nenhuma execução de browser foi feita.

A falha HTTP 404 anterior referia-se ao caminho `docs/src/intro.md`; o arquivo pertinente ao consumidor JavaScript é `docs/src/intro-js.md`. A pendência de localizar a fonte da versão exata fica resolvida por esta consulta. Uma tentativa adicional ao caminho de código `packages/playwright-core/src/server/utils/hostPlatform.ts` retornou 404 pela ferramenta de navegação e não foi usada para inferir comportamento. Não há conclusão de inexistência da release ou do pacote a partir desses caminhos incorretos/não recuperados.

### Menor encaminhamento recomendado, sem executar

1. **PATH apenas se houver instalação identificada:** não há diretório encontrado a adicionar nesta sessão. Se existir cópia portátil conhecida fora dos candidatos, indicar seu caminho e confirmar Node 24.22.1/npm da distribuição antes de recomendar inclusão somente no PATH da sessão; não adicionar caminhos presumidos.
2. **Ferramentas:** na ausência de tal cópia, disponibilizar por instalação posteriormente autorizada Node 24.22.1 LTS com npm 11.19.1 distribuído, sem atualização global separada ou substituição de versões. Isso resolve o impedimento de ferramentas, mas instalá-las no Windows 10 atual, isoladamente, não resolve a plataforma Playwright.
3. **Para atender conjuntamente a plataforma e as ferramentas:** preferir um ambiente Ubuntu 24.04 já disponível, conforme o plano e a documentação da tag, disponibilizando nele o mesmo Node/npm. Se não houver ambiente disponível, sua preparação (por exemplo WSL com Ubuntu 24.04 ou VM) depende de autorização e conferência próprias; nada foi configurado ou presumido instalado. A recomendação não exige atualizar este Windows nem alterar as versões do planejamento. Um Windows 11 já disponível também satisfaz o requisito documental de SO, sem que sua disponibilidade tenha sido verificada aqui.

Recomendações não equivalem a ações concluídas ou permissão para T002. T001 permanece aberta até as ferramentas planejadas e o ambiente utilizável serem verificados conforme seus critérios; T002–T067 permanecem não iniciadas. Os registros anteriores, evidências, especificação/planejamento, D009-01, seleção 010, main e exceção histórica IV005 foram preservados. Não houve instalação, atualização do sistema, alteração de PATH, configuração de ambiente, build, teste, implementação, stage, commit, push ou PR.

## Disponibilidade Ubuntu em 2026-11-01

**Resultado: nenhum Ubuntu 24.04 utilizável foi identificado; T001 permanece aberta.** Esta verificação tratou somente da disponibilidade de ambiente existente. O diagnóstico anterior de Windows/Node/npm/Playwright foi preservado e não foi repetido. Raiz, branch, HEAD `365fbe3cbfb7222057b6a71738a023829ee1d285`, seleção 010, main e as alterações recebidas nos dois registros foram conferidos sem stage. Evidências novas em `target/feature010-evidence/20261101T062449-T001-ubuntu-availability/`.

### WSL e distribuições

| Consulta somente de leitura | Resultado novo observado | Exit/alcance |
| --- | --- | --- |
| `Get-Command wsl.exe` | `C:/Windows/System32/wsl.exe` encontrado | Cmdlet, sem exit nativo |
| `wsl.exe --version` | Pacote WSL `2.1.5.0`; kernel informado `5.15.146.1-2`; WSLg `1.0.60` | Exit 0; versões de componentes, sem comprovar distribuição inicializável |
| `wsl.exe --list --verbose` | Falhou com `Wsl/WSL_E_WSL_OPTIONAL_COMPONENT_REQUIRED` | Exit **-1**, preservado; não é uma listagem bem-sucedida de zero distribuições |
| `wsl.exe --status` | Mesmo impedimento de componente opcional; mensagem admite necessidade de reinicialização | Exit **-1**, preservado; nenhuma ação sugerida pelo programa foi executada |
| `Get-CimInstance Win32_OptionalFeature`, filtrado por dois nomes | `Microsoft-Windows-Subsystem-Linux`: InstallState 2; `VirtualMachinePlatform`: InstallState 1 | Cmdlet; conforme [Microsoft](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-optionalfeature), 2=desabilitado e 1=habilitado |
| Leitura de `HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Lxss` | Chave existente, sem subchaves de distribuições | Nenhuma distribuição identificada para o usuário consultado; não examina outros perfis |
| `Get-AppxPackage -Name '*Ubuntu*'` | Nenhum pacote Ubuntu do usuário | Não prova ausência de imagem/instalação em local arbitrário ou outro perfil |

O executável e o pacote WSL existem, mas o componente opcional necessário está desabilitado. Sua presença **não** demonstra Ubuntu instalado, muito menos versão 24.04. Como a listagem do WSL foi bloqueada e os inventários específicos do usuário não apontaram distribuição, não há versão WSL1/WSL2 de distribuição a informar; o número 2.1.5.0 acima pertence ao pacote WSL. Não houve tentativa de inicializar uma distribuição, registro/importação ou execução de shell Linux.

### Verificação limitada de VM já configurada

`VBoxManage.exe`, `vmrun.exe` e `Get-VM`/`Get-VMHost` não foram resolvidos no PATH/sessão. Os caminhos conhecidos do VirtualBox e VMware Workstation em Program Files também não existem. Não foram encontrados o registro `HKLM:\SOFTWARE\Oracle\VirtualBox`, os registros VMware Workstation consultados, `%USERPROFILE%/.VirtualBox/VirtualBox.xml` ou `%APPDATA%/VMware/inventory.vmls`. Os diretórios padrão `%USERPROFILE%/VirtualBox VMs` e `%USERPROFILE%/Documents/Virtual Machines` não existem.

A consulta CIM de VMs em `root/virtualization/v2:Msvm_ComputerSystem` falhou com `Microsoft.Management.Infrastructure.CimException`, mensagem `Namespace inválido`, sem exit nativo. Não foi convertida em lista vazia bem-sucedida. **Nenhuma VM Ubuntu configurada foi identificada por esses meios.** Não foram varridos discos, imagens VHD/VMX, outros perfis ou serviços remotos; não se conclui ausência absoluta de uma VM fora desse recorte e nenhuma VM foi iniciada.

### O que pôde ser conferido no Ubuntu

| Critério dependente de ambiente existente | Estado |
| --- | --- |
| Versão efetiva Ubuntu por `/etc/os-release` e arquitetura por `uname` | Não verificados: nenhum ambiente Ubuntu acessível identificado |
| Node/npm Linux e Java 21 Linux | Não verificados; resultados Windows anteriores não substituem essas provas |
| Acesso Linux ao repositório e estado Git pelo caminho montado | Não verificados; nenhum mount/acesso Linux foi estabelecido |
| Possibilidade efetiva de executar o Maven Wrapper no Ubuntu | Não verificada; não se executou Wrapper nem download em Linux |

Somente a preparação estática do arquivo Unix no repositório foi conferida: `git ls-files --stage -- mvnw` informa modo `100755`, e `git check-attr text eol -- mvnw` informa texto/LF. Isso não comprova permissão real no futuro mount, ferramentas Linux ou cache Maven utilizável. O [harness](../../docs/harness.md) exige JDK 21, `unzip` e `sha256sum` ou `shasum`, além de rede para um primeiro download autorizado. Nenhum comando Java/Maven/Node ou consulta de portas foi repetido nesta verificação.

### Ação mínima recomendada e pré-requisitos

Recomendação concreta, **não executada**: habilitar o componente opcional WSL existente em sessão administrativa, concluir eventual reinicialização solicitada e instalar/registrar **Ubuntu 24.04 explicitamente**, usando WSL2. Só então conferir a versão real da distribuição e suas ferramentas. A [orientação oficial Microsoft](https://learn.microsoft.com/en-us/windows/wsl/install) prevê PowerShell elevado para instalação/habilitação e reinicialização; a [preparação manual](https://learn.microsoft.com/en-us/windows/wsl/install-manual) distingue componente WSL, plataforma de máquina virtual e distribuição. Não é necessário criar uma VM separada por falta de um executável WSL: o pacote já foi encontrado, embora ainda não esteja operacional para distribuições. Também não se recomenda atualização automática do pacote apenas por sua numeração, sem diagnóstico adicional.

A sessão atual não é elevada. `VirtualMachinePlatform` já foi informado como habilitado, mas a prontidão WSL2 não foi demonstrada. As leituras direcionadas retornaram `HypervisorPresent=true` e, no processador, `VMMonitorModeExtensions=false`, `SecondLevelAddressTranslationExtensions=false` e `VirtualizationFirmwareEnabled=false`; esse conjunto não basta para concluir falta de capacidade física ou prescrever mudança de BIOS/firmware. A virtualização e a inicialização WSL2 devem ser conferidas se permanecer algum impedimento após habilitar o componente. Não foram alterados recursos, firmware, serviços, permissões ou configurações.

Pré-requisitos para uma ação futura autorizada: administrador para habilitar recurso, possibilidade de reinicializar se requerida, rede/espaço para a distribuição e seu primeiro usuário. Como nenhum guest acessível foi identificado, ainda será preciso conferir nele Git, Node 24.22.1/npm distribuído 11.19.1 e JDK 21, além dos requisitos Unix do Wrapper; não se declarou essas ferramentas ausentes ou instaladas dentro de um Ubuntu que não foi encontrado. Nenhum desses itens foi instalado ou atualizado agora. T002+ não está autorizada por essa recomendação.

### Preservação do trabalho e fronteira das provas

Depois de um Ubuntu estar disponível, o caminho Windows poderá ser acessado pelo mount correspondente, normalmente `${WINDOWS_HOME_WSL}/dscommerce-speckit`, **a confirmar**, conforme a [documentação de interoperabilidade de arquivos WSL](https://learn.microsoft.com/en-us/windows/wsl/filesystems). O acesso ainda não foi demonstrado. Para preservar o estado atual, usar o mesmo working tree sem copiar/clonar/mover; primeiro comparar raiz, branch, HEAD, seleção, índice e os dois arquivos alterados/não rastreados pelo Git Linux. Não exigir limpeza descartando esse trabalho, nem executar reset/clean/stash/checkout, alterar finais de linha/permissões/configuração Git ou permitir edições simultâneas pelos dois ambientes. A recomendação de armazenar projetos no filesystem Linux por desempenho não autoriza migração nesta etapa. Nenhuma operação de repositório foi realizada em Linux.

Futuras provas U/I/B/R/J em Ubuntu continuam distintas da prova M de **clipboard nativo Windows**, com seu SO/browser/formato e eventual procedimento manual. Linux/headless, WSLg ou paste sintético não substituem essa prova. Nenhuma distribuição, ferramenta, PATH ou infraestrutura foi configurada, nem houve build/testes. Os registros anteriores e as 67 tarefas abertas, seleção 010, main, D009-01 e IV005 permanecem preservados.

## Preparação dos componentes Windows do WSL2 em 2026-11-01

**Checkpoint bloqueado por privilégios; nenhuma habilitação executada.** O pedido autorizou somente `Microsoft-Windows-Subsystem-Linux` e `VirtualMachinePlatform`, com `/norestart`. Na raiz e branch solicitadas, HEAD `365fbe3cbfb7222057b6a71738a023829ee1d285`, seleção 010, main e o estado recebido dos dois registros foram confirmados; índice vazio e 67 tarefas abertas. Os registros anteriores foram preservados.

| Ação efetivamente realizada | Resultado | Código/limite |
| --- | --- | --- |
| Verificar o token da sessão por `WindowsPrincipal.IsInRole(Administrator)` | `False`: sessão sem elevação administrativa | Expressão .NET; sem exit nativo |
| `Get-CimInstance Win32_OptionalFeature -Filter "Name='Microsoft-Windows-Subsystem-Linux' OR Name='VirtualMachinePlatform'" -ErrorAction Stop` | WSL: `InstallState=2`, desabilitado; VirtualMachinePlatform: `InstallState=1`, habilitado | Cmdlet concluído; sem exit nativo individual |
| Habilitar WSL por DISM | Não iniciado por falta de privilégios | Exit **indisponível**; não atribuir 0 nem presumir erro 740 sem executar |
| Habilitar VirtualMachinePlatform | Não necessário: já informado como habilitado | Operação não iniciada, sem exit |

Nenhum componente foi habilitado nesta sessão. Não foi tentada elevação, contorno de restrições, reinicialização ou desligamento. A necessidade de reboot decorrente desta preparação **ainda não foi determinada**, pois não houve operação de habilitação; isso não afirma ausência de reboot pendente no sistema. A presença do pacote ou o estado dos componentes não comprova WSL2 operacional.

### Retomada pelo usuário no PowerShell como administrador

A [Microsoft documenta a habilitação por DISM com `/all /norestart`](https://learn.microsoft.com/en-us/windows/wsl/install-manual), em PowerShell administrativo. Executar somente a pendência WSL abaixo, se a consulta ainda o mostrar desabilitado. A leitura de VirtualMachinePlatform não o altera; se seu estado divergir de `Enabled`, parar e registrar o novo estado antes de retomar. O bloco não foi executado pelo agente e não instala distribuição ou ferramentas.

```powershell
$ErrorActionPreference = 'Continue'
$vmFeature010 = Get-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform -ErrorAction Stop
$vmFeature010 | Select-Object FeatureName, State
if ($vmFeature010.State -ne 'Enabled') { throw 'Estado de VirtualMachinePlatform mudou; registrar e retomar a conferência antes de alterar' }
$wslFeature010 = Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Windows-Subsystem-Linux -ErrorAction Stop
$wslFeature010 | Select-Object FeatureName, State
if ($wslFeature010.State -in @('Disabled', 'DisabledWithPayloadRemoved')) {
    $global:LASTEXITCODE = $null
    & dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
    $wslFeatureExit010 = $LASTEXITCODE
    if ($wslFeatureExit010 -isnot [int]) { throw 'Exit numérico indisponível; não declarar sucesso' }
    Write-Output "WSL_ENABLE_EXIT=$wslFeatureExit010"
    if ($wslFeatureExit010 -eq 3010) {
        Write-Output 'Habilitação bem-sucedida; reinicialização manual necessária. Encerrar neste checkpoint.'
    } elseif ($wslFeatureExit010 -eq 0) {
        Write-Output 'DISM concluiu com sucesso; conferir saída e estado final quanto a reinicialização pendente.'
    } else {
        throw "Habilitação falhou; preservar saída e código $wslFeatureExit010. Não avançar."
    }
} elseif ($wslFeature010.State -eq 'EnablePending') {
    Write-Output 'Habilitação pendente; não repetir DISM. Reiniciar manualmente e encerrar neste checkpoint.'
} elseif ($wslFeature010.State -eq 'Enabled') {
    Write-Output 'WSL já habilitado; nenhuma habilitação repetida.'
} else {
    throw "Estado WSL inesperado: $($wslFeature010.State); registrar antes de prosseguir"
}
Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Windows-Subsystem-Linux -ErrorAction Stop | Select-Object FeatureName, State
Get-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform -ErrorAction Stop | Select-Object FeatureName, State
```

Guardar a saída completa, o valor numérico publicado e o estado final para acrescentá-los aos registros na retomada. `3010` é [sucesso com reinicialização necessária](https://learn.microsoft.com/en-us/windows/win32/debug/system-error-codes--1700-3999-); não é falha de habilitação. Exit 0 atesta sucesso do DISM, sem aprovar WSL2 ou Ubuntu; conferir também mensagem/estado `EnablePending`. Outros códigos devem ser registrados como falha/impedimento com a mensagem correspondente, sem substituí-los por um código presumido.

Se houver `3010`, `EnablePending` ou solicitação de reinicialização na saída, **encerre neste checkpoint e faça a reinicialização manualmente**, em momento escolhido após salvar o trabalho. Não executar comando de reinicialização automática. Após voltar, conferir somente os dois componentes e registrar seus estados antes de decidir qualquer preparação adicional. Ubuntu, Node/npm, dependências e navegadores continuam fora deste pedido; não executar build/testes ou iniciar T002+. T001 permanece aberta, assim como T002–T067. Nenhum repositório foi copiado/clonado/movido; branch, HEAD, main, seleção 010, D009-01, contratos e IV005 foram preservados. A prova de clipboard nativo Windows permanece separada das futuras provas Linux.

## Retomada T001 com Ubuntu WSL2 em 2026-11-01

**Resultado atual: T001 concluída somente como preparação.** Esta retomada autorizada resolve os bloqueios históricos acima, preservando seus registros. Inventário, metadados e comandos de versão não equivalem a PASS funcional. T002–T067 não foram iniciadas.

### Identidade e acesso ao mesmo working tree

Antes de qualquer escrita, Windows e Linux confirmaram as raízes `%USERPROFILE%/dscommerce-speckit` e `${WINDOWS_HOME_WSL}/dscommerce-speckit`, branch real `010-jornada-consumidora`, HEAD `365fbe3cbfb7222057b6a71738a023829ee1d285`, main `6b90e6f44ae2d0f407e7f6efd484a485c560922d`, seleção `specs/010-jornada-consumidora` e índice vazio. Recebidos somente `quickstart.md` modificado e `execution.md` não rastreado, com 67 tarefas abertas. Não houve cópia, clone ou movimentação do repositório.

Comandos: `git rev-parse --show-toplevel`, `git branch --show-current`, `git rev-parse HEAD`, `git rev-parse main`, `git status --short --untracked-files=all`, `git diff --cached --name-only` (primeiro inventário Linux: `--stat`) e leitura de `.specify/feature.json`. Consultas Git registradas: exit 0. O primeiro status Linux listou diferenças adicionais: o Windows lê `core.autocrlf=true` de `C:/Program Files/Git/etc/gitconfig`; `git config --show-origin --get core.autocrlf` no Linux retornou 1, sem valor. `git ls-files --eol -- pom.xml mvnw mvnw.cmd` mostrou POM CRLF no working tree/LF no índice e `mvnw` LF. A consulta Linux `git -c core.autocrlf=true status --short --untracked-files=all` reproduziu exatamente os dois arquivos recebidos, exit 0; índice vazio, exit 0. Opção apenas de processo: nenhuma configuração Git, finais de linha ou permissões foram alterados.

`sha256sum` Linux retornou 0 e `Get-FileHash` Windows produziu os mesmos hashes **recebidos, antes dos acréscimos**:

| Arquivo | SHA-256 recebido |
| --- | --- |
| `quickstart.md` | `99568eae7564abb229e743f00a4fe22fedf85c3381f16e415424426ac474aaed` |
| `execution.md` | `682298a84c912b74ce5bc5390c28ccc6c3fa91290d0eaae6deb52bda78498fd3` |

### Preparação manual informada e estado confirmado

O usuário informou DISM exit **3010**, reboot concluído, WSL atualizado para 3.0.3 e Ubuntu-24.04/primeiro usuário instalados. São eventos da preparação manual relatada; não se atribui ao agente execução de DISM ou novo exit de instalação. Não foram repetidos.

| Conferência atual | Observado | Exit/alcance |
| --- | --- | --- |
| `wsl --version` | WSL `3.0.3.0`, kernel do pacote `6.18.54.1-1`, WSLg `1.0.79` | 0 |
| `wsl --list --verbose` | `Ubuntu-24.04`, `Running`, versão **2** | 0; versão WSL da distribuição, distinta do pacote |
| CIM dos dois componentes Windows | WSL e VirtualMachinePlatform `InstallState=1` | Cmdlet concluído, sem exit nativo |
| `cat /etc/os-release` | Ubuntu **24.04.5 LTS**, `VERSION_ID=24.04`, Noble | 0 |
| `uname -m`; `uname -r`; `id -un` | `x86_64`; `6.18.54.1-microsoft-standard-WSL2`; `usuario-local-wsl` | 0 cada |
| `git --version` | Git Linux `2.43.0` | 0; já disponível |

### Inventário, instalações restritas e integridade

`command -v` encontrou Git, curl, wget, sha256sum, tar, xz, ss e sudo, exit 0 cada; Java/javac, Node/npm e unzip retornaram 1, sem iniciar versões ausentes. Consultas direcionadas a `/usr/lib/jvm`, `/opt/java`, `/opt/node`, `/usr/local/bin/node`, `/usr/local/bin/npm`, `~/.local/opt`, `~/.nvm/versions/node` e `~/.jdks` não localizaram instalações (`ls -ld`, exit 2 cada). `dpkg-query` confirmou certificados/curl/Git/tar/xz existentes e JDK/unzip ausentes, exit agregado 1. Sem varredura de disco.

`sudo -n true` retornou 1, solicitando senha. As instalações autorizadas usaram a capacidade administrativa da distribuição por `wsl -d Ubuntu-24.04 -u root --exec bash ...`, sem solicitar ou armazenar senha. Verificações finais e Wrapper rodaram como usuário Linux normal.

| Ação no Ubuntu | Resultado | Exit |
| --- | --- | --- |
| `apt-cache policy openjdk-21-jdk-headless unzip`, antes do update | Não instalados; índice inicial anunciava JDK `21.0.12+8-1~24.04` | 0 |
| `apt-get -o APT::Update::Error-Mode=any update` | Índices oficiais atualizados, sem upgrade geral | 0 |
| Nova policy; `apt-get --simulate --no-install-recommends install openjdk-21-jdk-headless unzip` | Candidato JDK `21.0.12.1+1-1~24.04.4`, unzip `6.0-28ubuntu4.1`; oito novos, zero upgrades/remoções | 0 cada |
| `DEBIAN_FRONTEND=noninteractive apt-get --yes --no-install-recommends install openjdk-21-jdk-headless=21.0.12.1+1-1~24.04.4 unzip=6.0-28ubuntu4.1` | JDK/JRE headless, unzip e pré-requisitos obrigatórios instalados | 0 |
| `curl --fail --location --silent --show-error --proto '=https' --tlsv1.2`, com timeout | Índice Node, `SHASUMS256.txt` e `node-v24.22.1-linux-x64.tar.xz`, versão exata oficial | 0 cada download |
| Seleção exata do checksum; `sha256sum -c node-selected.sha256` | Um registro exato; arquivo Node `OK`, também imediatamente antes da extração | 0 na seleção e nas duas conferências |
| `tar -xJf node-v24.22.1-linux-x64.tar.xz -C /opt` | `/opt/node-v24.22.1-linux-x64`, destino previamente ausente | 0 |
| `ln -s /opt/node-v24.22.1-linux-x64/bin/node /usr/local/bin/node`; equivalente para `npm` | Links novos, destinos ausentes conferidos; npm permanece o da distribuição | 0 cada |

O planejamento fixa Java **21**, sem fornecedor/patch Linux obrigatório. Escolhido OpenJDK Ubuntu 21 headless: patch observado após atualizar índices e explicitamente solicitado na instalação, sem substituição de major. Pacotes novos: `openjdk-21-jdk-headless` e `openjdk-21-jre-headless` `21.0.12.1+1-1~24.04.4`, unzip `6.0-28ubuntu4.1`, ca-certificates-java `20240118`, java-common `0.75+exp1`, libnspr4 `2:4.35-1.1build1`, libnss3 `2:3.98-1ubuntu0.3`, libpcsclite1 `2.0.3-1build1`. Oito novos, zero upgrades/remoções; nenhum recomendado/sugerido solicitado.

APT utilizou somente `archive.ubuntu.com` e `security.ubuntu.com`, com `Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg`, sem aceitar repositório inseguro. APT verifica assinatura dos índices e hashes dos pacotes conforme [apt-secure oficial Ubuntu](https://manpages.ubuntu.com/manpages/noble/man8/apt-secure.8.html); não se afirma assinatura individual manual dos DEBs. [Pacote oficial JDK 21](https://packages.ubuntu.com/noble-updates/openjdk-21-jdk-headless).

Fontes Node: [release 24.22.1 LTS](https://nodejs.org/en/blog/release/v24.22.1/), [índice](https://nodejs.org/dist/index.json), [arquivo Linux x64](https://nodejs.org/dist/v24.22.1/node-v24.22.1-linux-x64.tar.xz) e [SHA-256 oficial](https://nodejs.org/dist/v24.22.1/SHASUMS256.txt). Hash conferido: `6c172a9ab6718f7b801fb5a7bd486af2ee5e32758086a04b84fcce2aa77095e6`. Checksum por HTTPS verificado, sem GPG manual. Índice confirmou LTS Krypton/npm `11.19.1`. Sem upgrade separado de npm ou edição de PATH/profile: `/usr/local/bin` já é resolvido pelo ambiente.

### Critérios T001: planejado e observado

| Critério planejado | Observado na retomada | Decisão/limite |
| --- | --- | --- |
| Java/JDK 21 | `java --version` e `javac --version`: **21.0.12.1**, Ubuntu; exit 0 cada | Ferramentas identificadas, sem compilação |
| Wrapper Maven 3.9.16 | `env MVNW_VERBOSE=true ./mvnw --version`: **3.9.16**, Java **21.0.12.1**, Linux/amd64; exit 0 | Executável no mount; sem goals de build/teste |
| Spring Boot 3.3.4 | Parent do `pom.xml` **3.3.4**, propriedade Java **21** | Leitura estática, framework não iniciado |
| Node 24.22.1 LTS/npm distribuído | `node --version`: **v24.22.1**; `npm --version`: **11.19.1**; exit 0 cada | Disponibilidade local por comando de versão |
| SO Ubuntu 24.04 | **24.04.5 LTS x86_64**, WSL2 | Plataforma listada na documentação exata, sem browser |
| Loopback 8080/5173 | `ss -H -ltn 'sport = :8080 or sport = :5173'`: sem saída, exit 0; `Get-NetTCPConnection -State Listen` Windows filtrado: nenhum listener, zero erros, às `2026-11-01T07:29:28.9366302-03:00` | Snapshot, sem reserva/bind/serviço |
| Metadados exatos research R2 | Oito GETs HTTPS ao registry oficial: HTTP **200**, curl exit **0** cada; nome/versão/engines/peers lidos | Disponibilidade e compatibilidade central declaradas, sem grafo resolvido |

`test -x ./mvnw` retornou 0. O cache Linux específico estava ausente (`test -d ~/.m2/wrapper/dists/apache-maven-3.9.16`: exit 1). `JAVA_HOME`, `MAVEN_USER_HOME`, `MVNW_REPOURL`, `MVNW_USERNAME` e `MVNW_PASSWORD` estavam unset. O Wrapper baixou da URL oficial preservada nas propriedades, verificou o ZIP com `distributionSha256Sum=5af3b743dd8b876b5c45da33b676251e5f1687712644abb4ee519ca56e1d89ce` pelo fluxo existente e extraiu em `$HOME/.m2/wrapper/dists/apache-maven-3.9.16/56ba1f9f`. A execução nova sem cache, com checksum obrigatório preservado e exit 0, passou por essa conferência; não há exit individual exposto para o hash interno. Maven não foi instalado globalmente. O stderr de wget aparece como `NativeCommandError` do PowerShell 5.1 no log combinado; a chamada continuou e os exits do Wrapper e transporte WSL foram ambos 0.

Os oito endpoints são os links exatos de [research R2](research.md#r2--versões-e-compatibilidade): React/DOM **19.3.1**, TypeScript **7.0.2**, Vite **8.3.5**, plugin React **6.1.2**, Vitest **5.0.5**, Playwright Test **1.64.1**, lossless-json **4.3.3**. O resumo preserva também os demais peers, sem presumir resolução pelo futuro lockfile. **Inferência documental:** Node 24.22.1 satisfaz engines centrais; React/DOM e Vite/plugin/Vitest aceitam-se nas restrições centrais. Sem compatibilidade conjunta comprovada.

O GET do [raw Playwright v1.64.1](https://raw.githubusercontent.com/microsoft/playwright/v1.64.1/docs/src/intro-js.md) respondeu HTTP 200/curl exit 0. Requisitos incluem WSL, Ubuntu 24.04 x86-64/arm64 e linha Node 24.x. Resolve o impedimento documental da plataforma escolhida, sem afirmar navegador instalado ou iniciado.

### Evidências, conclusão e pendências

Evidência local: `target/feature010-evidence/20261101-T001-wsl2-7eb71ed6/`, ignorada pelo Git: comandos pontuais `.sh`, auxiliar de transporte PowerShell, logs, `*.exit` das ferramentas, `*.transport.exit` do WSL, metadados públicos, checksum/arquivo Node, hashes dos arquivos recebidos e manifesto desta execução. Não implementa runner T003 nem produz `runner.exit`. Bash capturou `rc=$?` imediatamente após chamadas; PowerShell limpou `$LASTEXITCODE`, copiou imediatamente e validou inteiro antes de gravar. As primeiras consultas Linux anteriores à pasta foram capturadas no console; resumo acima, sem inventar logs retroativos. Nenhum arquivamento em massa de históricos.

**Decisão: preparação T001 satisfeita no Ubuntu; somente T001 marcada.** Sem impedimento concreto remanescente da T001. Restam **66 tarefas abertas**, T002–T067, não iniciadas. Lockfile, dependências frontend, browsers, typecheck/build, testes e aplicação continuam futuros e não foram executados. Clipboard nativo **Windows** permanece prova independente e pendente; WSL2/WSLg/Linux/headless ou paste sintético não a substituem.

Preservados históricos, main, seleção 010, spec/checklist, plan/research/modelo, contratos, D009-01 e **IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito**. A revisão final de diff, referências, whitespace e arquivos fora do escopo é registrada em [execution.md](execution.md#retomada-t001-com-ubuntu-wsl2-em-2026-11-01). Sem stage, commit, push ou PR.

## T002 — configuração isolada em 2026-11-01

**T002 concluída como configuração e resolução de lockfile, sem aprovação funcional.** Dependência T001 reutilizada a partir do [registro Ubuntu WSL2](#retomada-t001-com-ubuntu-wsl2-em-2026-11-01): Ubuntu 24.04.5 x86_64/WSL2, JDK 21.0.12.1, Node 24.22.1, npm 11.19.1 e Wrapper Maven 3.9.16. Nenhuma ferramenta foi reinstalada nem seus comandos de versão repetidos.

### Identidade, escopo e prevenção de duplicação

Confirmados Windows `%USERPROFILE%/dscommerce-speckit` e Linux `${WINDOWS_HOME_WSL}/dscommerce-speckit`, branch `010-jornada-consumidora`, HEAD `365fbe3cbfb7222057b6a71738a023829ee1d285`, main `6b90e6f44ae2d0f407e7f6efd484a485c560922d` e seleção 010. Recebidos quickstart/tasks modificados e execution não rastreado, nada staged; T001 marcada e T002–T067 abertas. Os hashes dos três documentos coincidiram nos dois ambientes antes de escrever. Git Linux usou `-c core.autocrlf=true` somente por processo, conforme T001; nenhuma configuração Git, branch, seleção, permissão ou arquivo histórico foi substituído.

Inventário prévio de processos Windows e `ps -eo pid,comm` Linux: nenhum processo Linux Node/npm/Java/Vite/Vitest/Playwright da feature; nenhum processo foi encerrado. `frontend/` não existia e a busca direcionada em `target/feature010-evidence/`, profundidade 2, não encontrou T002 anterior. Antes das duas tentativas npm foram conferidos novamente processos, ausência de lockfile/node_modules e resultados daquela tentativa. Não houve cópia/clone/movimentação do projeto ou escrita simultânea Windows/Linux.

A skill [speckit-implement](../../.agents/skills/speckit-implement/SKILL.md) foi aplicada somente a T002. O comando Windows `powershell.exe -NoProfile -File .specify/scripts/powershell/check-prerequisites.ps1 -Json -RequireTasks -IncludeTasks` retornou 0, FEATURE_DIR absoluto correto e research/modelo/contracts/quickstart/tasks disponíveis; seleção permaneceu byte a byte igual. Checklist requirements: 16/16 marcados, zero abertos, gate documental somente. Constituição, T002/dependência/fluxo de tasks e contexto de planejamento/contratos foram lidos. `.specify/extensions.yml` ausente antes e depois: sem hooks. Root `.gitignore` já cobre Java/evidências; ignore frontend foi criado. Nenhuma configuração Docker/ESLint/Prettier/Terraform/Helm foi encontrada; pacote privado, sem publicação/npmignore.

### Arquivos de T002

| Arquivo novo em frontend | Entrega |
| --- | --- |
| [package.json](../../frontend/package.json) | Privado/ESM, Node e npm exatos; dependências diretas exatas e scripts dev/preview/typecheck/build/U/I/B/R |
| [package-lock.json](../../frontend/package-lock.json) | Gerado pelo npm 11.19.1, lockfileVersion 3, 94 entradas de pacotes resolvidas além da raiz |
| [tsconfig.json](../../frontend/tsconfig.json) | ES2022/BigInt, DOM, JSX React, strict, resolução Bundler e noEmit; inclui src/tests/configs futuros |
| [vite.config.ts](../../frontend/vite.config.ts) | Dev/preview explícitos em 127.0.0.1:5173/strictPort; contexto vazio ou /api; target somente origem HTTP(S) loopback; allowlist ancorada; sem rewrite/redirect automático; falha de proxy 502 JSON |
| [vitest.config.ts](../../frontend/vitest.config.ts) | Projetos unit/integration, globs exclusivos, ambiente Node, sem globals; retry 0 e seleção vazia não aprovada |
| [playwright.config.ts](../../frontend/playwright.config.ts) | Seis projetos controlled/real × Chromium/Firefox/WebKit, diretórios disjuntos, retry 0/um worker, sem trace/vídeo/screenshot; servidor Vite próprio, sem reuso ou inicialização Java |
| [.gitignore](../../frontend/.gitignore), [index.html](../../frontend/index.html) | Dependências/build/cache/relatórios/env ignorados; HTML pt-BR com root e entrada /src/main.tsx prevista em T010 |

Pins: React/DOM 19.3.1, TypeScript 7.0.2, Vite 8.3.5, plugin React 6.1.2, lossless-json 4.3.3, Vitest 5.0.5, Playwright Test 1.64.1. Tipos escolhidos e fixados: `@types/react`/`@types/react-dom` **19.3.0**, `@types/node` **24.10.1**. Metadados oficiais React/DOM consultados em `/latest` informaram 19.3.0 e peer de tipos React `^19.3.0`; Node foi consultado pelo endpoint exato 24.10.1. Os três curls retornaram 0; respostas preservadas. Tipos compatíveis por metadados/resolução, ainda sem typecheck. Fontes: [tipos React](https://registry.npmjs.org/@types/react/19.3.0), [tipos DOM](https://registry.npmjs.org/@types/react-dom/19.3.0), [tipos Node](https://registry.npmjs.org/@types/node/24.10.1).

`appType: 'mpa'` desativa o fallback SPA de paths para index.html mantendo a entrada HTML; a aplicação continuará SPA por fragmentos, com base de assets `/` independente da API. A allowlist abrange apenas products e detalhe numérico, login, orders e detalhe numérico, com query/contexto intactos; não encaminha admin/cart/me. Configuração inválida interrompe carregamento com mensagem fixa sem ecoar entrada. Não há adaptação de backend, CORS/guards ou Maven. Fontes de configuração: [Vite appType](https://vite.dev/config/shared-options#apptype), [proxy dev](https://vite.dev/config/server-options#server-proxy), [preview](https://vite.dev/config/preview-options#preview-proxy), [projetos Vitest](https://vitest.dev/config/projects), [Playwright](https://playwright.dev/docs/test-configuration).

### Resolução executada e exits

Na pasta frontend, usando o npm já preparado, a resolução bem-sucedida foi:

```sh
npm install --package-lock-only --ignore-scripts --strict-peer-deps --engine-strict \
  --no-audit --no-fund --registry=https://registry.npmjs.org/ \
  --userconfig="$ev/npm-user.npmrc" --globalconfig="$ev/npm-global.npmrc" \
  --global=false --workspaces=false --package-lock=true \
  --include=dev --include=optional --fetch-retries=0
```

`ev` foi o caminho absoluto da evidência desta execução; os dois npmrc são arquivos vazios distintos, apenas nessa pasta ignorada. Nenhuma configuração de usuário/global foi alterada. [npm documenta package-lock-only](https://docs.npmjs.com/cli/v11/commands/npm-install/#package-lock-only) como resolução do lock sem instalar dependências. Scripts de ciclo de vida ficaram desabilitados; sem audit/requisições adicionais de auditoria, force ou legacy-peer-deps.

| Comando/verificação efetivamente executada | Resultado | Exit |
| --- | --- | --- |
| Primeira resolução, com userconfig e globalconfig ambos /dev/null | npm rejeitou double-loading antes de resolver; sem lock/dependências. Logs mantidos, sem interpretar como RED funcional | npm 1, transporte WSL 1 |
| Resolução corrigida acima | up to date in 20s; lock gerado, sem node_modules | npm 0, transporte WSL 0 |
| `node --check frontend/vite.config.ts`, equivalente vitest e playwright | Sintaxe aceita sem carregar imports/dependências | 0 cada |
| Revisão pontual Node de JSON/lock e arquivos novos | Pins/root sincronizados, 94 versões/resolved HTTPS do registry oficial/integrity presentes, oito arquivos LF e sem saídas de execução | 0 |
| `npm ls --package-lock-only --all --json --offline`, com os dois npmrc vazios | Grafo do lock aceito sem instalação, stderr vazio | npm 0 |
| `git check-ignore -v` para dependências/build/cache/relatórios/env | 12 caminhos representativos corretamente ignorados, sem criar arquivos fictícios | 0 |
| `git check-ignore` para os oito arquivos de autoria/lock | Nenhum arquivo fonte ignorado, sem saída | 1 esperado |

O aviso npm 11.19.1 → 12.2.1 foi apenas preservado; nenhuma atualização executada. WSL emitiu aviso de falha da sessão systemd do usuário; Bash e comandos da tarefa executaram, com os exits registrados. Não houve diagnóstico/reparo de serviços fora do escopo. O exit de transporte WSL não substitui o exit npm. Não existe runner T003 executado, portanto não se inventou runner.exit. Bash copiou `$?` imediatamente; o pai PowerShell limpou/copiou/validou `$LASTEXITCODE` imediatamente.

94 é contagem de entradas de pacote, **não testes**. A presença dos campos integrity é metadado do lock, sem nova comprovação dos tarballs, pois não foram instalados/extraídos. Resolução estrita, npm ls e sintaxe não comprovam compatibilidade binária, typecheck, build, execução dos proxies ou comportamento da interface.

### Evidência e fronteira final

Evidência nova: `target/feature010-evidence/20261101-T002-config-3c7bf9ac/`, com inventário, hashes/snapshots documentais recebidos, metadados dos tipos, comandos/logs/exits das duas tentativas, grafo do lock, revisão estática e manifesto. Evidências T001 e demais históricos preservados. A revisão final está em [execution](execution.md#t002--configuração-isolada-em-2026-11-01).

**Somente T002 marcada nesta execução; T001 preservada e T003–T067 abertas (65).** Não foram criados src/tests/tools, instaladas dependências/browsers, executados npm ci, typecheck/build, testes, aplicação ou Maven. A entrada main.tsx pertence a T010; infraestrutura de evidência T003, instalação T004 e gate funcional C0/T011 permanecem pendentes. Clipboard nativo Windows continua prova separada das futuras provas Linux. Main, seleção 010, contratos, D009-01 e **IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito** preservados. Sem stage, commit, push ou PR.

## T003 — infraestrutura de evidência em 2026-11-01

**Entrega de infraestrutura, sem validação operacional de T004 ou aprovação funcional.** A T003 depende somente da configuração T002. Node/npm/JDK/Wrapper preparados na T001 são reutilizados; pins, lockfile, scripts/seletores, proxy dev/preview e os oito arquivos frontend recebidos permanecem inalterados. [Registro da execução e revisão](execution.md#t003--infraestrutura-de-evidência-em-2026-11-01).

### Interface dos scripts e plano de execução futuro

[tools/evidence.sh](../../frontend/tools/evidence.sh) e [tools/evidence.ps1](../../frontend/tools/evidence.ps1) lançam [tools/reconcile.mjs](../../frontend/tools/reconcile.mjs), coordenador sem dependência externa. O Bash é invocado explicitamente, sem exigir mudança de permissão. Node é resolvido pelo ambiente preparado; não há instalação automática, npx, shell implícito, retry, compra, inicialização/encerramento de serviço ou upload dentro destes scripts.

Exemplos **futuros**, somente após dependências/autorias/gates da seleção; não executados nesta T003. O plano deve ser um JSON revisado, sem segredos, com os comandos e a seleção exatos. Caminho relativo do plano parte do diretório do chamador; cwd dos comandos parte da raiz do repositório. Usar novo runId/etapa, sem reaproveitar diretório existente:

```bash
bash frontend/tools/evidence.sh /caminho/absoluto/plano.json RUN_ID unit-f0
runnerExit010=$?
# Guardar imediatamente runnerExit010 no registro do pai; não é o exit do Vitest/npm.
```

```powershell
$global:LASTEXITCODE = $null
& powershell.exe -NoProfile -File frontend/tools/evidence.ps1 -Plan C:/caminho/plano.json -RunId RUN_ID -Stage unit-f0
$runnerExit010 = $LASTEXITCODE
if ($runnerExit010 -isnot [int]) { throw 'Exit do runner indisponível' }
```

O exemplo PowerShell exige Node disponível nesse ambiente; não afirma preparação de Node no Windows. O ambiente aplicável preparado é Ubuntu/WSL2 no mesmo working tree. Se o pai for Windows chamando WSL, capturar também o exit do transporte, imediatamente, separado dos arquivos da ferramenta e de runner.exit. Sem pipeline/tee nos lançadores: o Bash captura `$?` na primeira instrução após Node; PowerShell limpa LASTEXITCODE, copia na instrução seguinte e verifica inteiro. O coordenador Node chama processos sem shell e copia `spawnSync.status` imediatamente, antes de logs ou arquivos. Status nulo/sinal/erro de processo não vira zero.

Exemplo de **estrutura** de plano U/F0; preencher identificação/versões com evidência aplicável antes de usar, depois de T004/T005/T006. Não executar agora. Os mesmos arquivos, projetos e filtros devem constar de discovery e execute; selection é metadado de revisão, não altera argumentos automaticamente:

```json
{
  "format": "vitest",
  "layer": "U",
  "project": "unit",
  "context": "none",
  "variant": "F0",
  "database": "none",
  "selection": ["tests/unit/foundation.test.ts"],
  "criteria": [
    "specs/010-jornada-consumidora/tasks.md",
    "specs/010-jornada-consumidora/contracts/validation-matrix.md"
  ],
  "environment": {
    "os": "Ubuntu 24.04.5 x86_64 / WSL2 — conferir aplicabilidade",
    "versions": {"baseline": "T001; completar versões efetivas/refs T004 antes de executar"}
  },
  "secretEnv": [],
  "discovery": {
    "executable": "node",
    "cwd": "frontend",
    "args": ["node_modules/vitest/vitest.mjs", "list", "--config", "vitest.config.ts", "--project", "unit", "tests/unit/foundation.test.ts", "--no-static-parse", "--json={evidence}/discovery.json"]
  },
  "execute": {
    "executable": "node",
    "cwd": "frontend",
    "args": ["node_modules/vitest/vitest.mjs", "run", "--config", "vitest.config.ts", "--project", "unit", "tests/unit/foundation.test.ts", "--reporter=json", "--outputFile={evidence}/result.json"]
  }
}
```

`{repo}`, `{evidence}` e `{suffix}` são as únicas substituições, feitas como strings de argumentos, sem eval. evidence é o diretório absoluto exclusivo `target/feature010-evidence/<runId>/<etapa>/`; suffix é `<runId>-<etapa>`. Campos obrigatórios: format/layer/context, seleção não vazia, fontes existentes em criteria, environment.os/versions, variante/banco e secretEnv (pode ser vazio quando não há segredo no contexto). Os nomes em secretEnv referenciam valores já presentes no ambiente do pai: usados só em memória para busca literal/JSON escapado, nunca copiados, impressos ou digeridos. Não passar segredo como argumento, plano, título, parâmetro de teste ou campo environment. Não exportar ambiente completo.

### Descoberta, formatos e reconciliação

- `format: vitest`, camada U/I, projeto unit/integration: descoberta JSON de `vitest list`; execução JSON do reporter. Reconstrói os títulos com ancestorTitles/title para corresponder aos nomes aninhados da descoberta. Usar coleta efetiva `--no-static-parse` quando os casos dependem de parametrização/runtime; não aprovar inventário estático incompleto.
- `format: playwright`, camada B/R: usar o CLI local `node node_modules/@playwright/test/cli.js test`, config recebido e os três `--project` correspondentes do script T002. Discovery acrescenta `--list --reporter=json`; execute usa `--reporter=json --output={evidence}/browser-artifacts`. Definir `PLAYWRIGHT_JSON_OUTPUT_NAME` em `discovery.env` para `{evidence}/discovery.json` e em `execute.env` para `{evidence}/result.json`. Contexto e variáveis aprovadas permanecem explícitos; env do comando recebe só valores não secretos. Raiz de arquivos vem do rootDir do JSON. Cada identidade inclui arquivo, título aninhado e projeto/browser. O runner exige os três projetos da camada, retries 0/repeatEach 1, um resultado por teste e ausência de anexos. Não iniciar R antes de JH aprovado/aplicável; esse gate, banco/instância/portas e os recursos continuam responsabilidade do procedimento de T056/T058.
- `format: surefire`, camada J: discovery produz JSON normalizado de casos reais descobertos **antes** de executar, com file=classe Java qualificada, title=método/assinatura/identidade de parâmetro como será relatado, project=surefire. Não usar contagem histórica, presença de classes-fonte ou testes de uma execução anterior como descoberta atual. O produtor de descoberta Java e a conferência do plugin efetivo devem estar disponíveis no gate Java; ausência deles bloqueia a execução. T003 fornece o contrato de entrada e a captura, sem instalar ferramenta de descoberta Java ou executar Maven.
- `format: normalized`, somente camada infra: discovery e resultado usam `{"tests":[{"file":"identidade neutra","title":"caso/vetor neutro","project":"infra"}]}`; no resultado cada item acrescenta status passed/failed/error/skipped/interrupted. Destinado aos exercícios de infraestrutura de T004, separado de contagem U/I/B/R/J. Não converte instalação, typecheck ou build em prova funcional.

Discovery escreve `{evidence}/discovery.json`; alternativa `discovery.stdoutJson: true` usa stdout JSON puro capturado em discovery.stdout.log, sem wrapper npm que misture banners. Execute escreve `{evidence}/result.json`, exceto Surefire. Nenhum arquivo/resultados de exemplo é criado automaticamente. Descoberta não zero, vazia, duplicada, inválida ou com projeto divergente impede iniciar execute. Resultado ausente/vazio, identidade ausente/extra/duplicada, skipped, erro, falha ou interrupção impede aprovação. Não somar runners ou transformar 56 cenários em quantidade de testes. Numeração/parâmetros e vetores devem usar identidades neutras, sem operandos sensíveis.

Para Surefire, exigir no plano `surefireSuffixConfirmed: true`, `surefirePluginEvidence` com caminho de prova sanitizada do plugin efetivo e `surefireClassSuffix: "parentheses"` ou `"none"`, conforme observado/confirmado para esse plugin. O comando execute deve incluir literalmente `-Dsurefire.reportNameSuffix={suffix}`. O runner recusa arquivos com esse sufixo preexistentes; copia imediatamente somente XML/TXT/`-output.txt` desse sufixo, incluindo quando Maven falhar, sem remover ou copiar em massa relatórios anteriores. Reconcilia XML por testcase, valida contadores, rejeita DTD/entidades externas/XML truncado/reexecuções e remove da identidade somente o sufixo de classe explicitamente confirmado. Não altera POM, plugin, produção ou expectativas históricas.

### Exits, preservação e limites

`discovery.tool.exit` e `execution.tool.exit` são os exits numéricos dos processos diretamente chamados, identificados pelos comandos no plano (Vitest/Playwright via Node, Wrapper ou produtor). Npm só tem exit npm quando diretamente chamado. `*.exit-unavailable.txt` indica ausência de status numérico, sem fabricar arquivo tool.exit. `runner.exit` é independente: **0** somente para descoberta, execução e reconciliação aprovadas com preservação concluída; **1** para execução/reconciliação não aprovada; **70** para preparação/processo/varredura/arquivo/manifesto inválidos. O pai preserva seu próprio exit do lançador/transporte. Falha ao criar/escrever a pasta pode impedir a existência de runner.exit: o processo ainda retorna não zero e emite diagnóstico fixo. Interrupção externa sem retorno não é aprovação nem exit zero.

O coordenador preserva plano, revisão HEAD/branch/main/seleção/status, identidades SHA-256/tamanho de fontes rastreadas e novas não ignoradas, plataforma Node/SO/arquitetura e metadados pertinentes declarados. Não captura conteúdo de diff ou ambiente. Compara novamente fontes/HEAD após executar para impedir aprovação de uma revisão alterada durante a prova. Criteria e configuração/lock/runner estão identificados pelo inventário de fontes; revisão de dependências transitivas/fixtures/ambiente e decisão de reutilização continuam explícitas no registro da tarefa. Um hash do SHA base sozinho não identifica o working tree.

Stdout/stderr são mantidos em memória, até 64 MiB por stream, e varridos antes de gravar, sem encaminhamento ao console. Estouro/erro de processo bloqueia aprovação. Relatórios nativos são varridos antes de cópia/hash e o manifesto só é gravado depois da varredura de toda a etapa. O scanner bloqueia valores conhecidos, formatos Bearer/JWT/chave privada, NUL e campos sensíveis rotulados, com diagnóstico fixo sem operandos; não é prova de ausência de segredo arbitrário, codificado, derivado ou sem rótulo. Asserções sensíveis devem comparar somente em memória e publicar booleanos/IDs neutros. XML de Surefire pode conter propriedades/logs: se houver conteúdo sensível, bloquear a publicação, sem chamar a saída bruta de sanitizada. Saída insegura produz runner 70/sem manifesto válido; arquivos originais de ferramentas permanecem locais e não são autorização de upload. Não arquivar senha/representação/token nem seus hashes. HAR, trace, vídeo, screenshots, storageState e anexos continuam proibidos; artefato com extensão não autorizada impede manifesto aprovado.

A etapa preserva relatórios/resultados seguros antes da próxima ferramenta, inclusive em falha de teste; falha de invocação/exit também tenta preservar relatórios antes de encerrar. `manifest.json` relaciona SHA-256 e tamanho de todos os arquivos aprovados da etapa, incluindo os bytes finais fixos de runner.exit, excluindo apenas a si próprio. O marcador runner.exit é publicado por rename somente depois de gravar/varrer as evidências e o manifesto, evitando zero provisório antes de arquivar. Falha de manifesto/gravação força runner 70; não equivale a falha funcional da jornada. Diretório existente ou symlink é recusado. Não há limpeza de evidência anterior. O chamador confere processos/resultados/serviços pertinentes e coordena escritas sequenciais no mesmo working tree antes de usar os scripts; os lançadores não matam processos nem fazem reserva de portas.

Fontes de formato consultadas nesta autoria: [CLI Vitest](https://vitest.dev/guide/cli.html#vitest-list), [coleta v5.0.5](https://raw.githubusercontent.com/vitest-dev/vitest/v5.0.5/packages/vitest/src/node/cli/cli-api.ts), [nomes v5.0.5](https://raw.githubusercontent.com/vitest-dev/vitest/v5.0.5/packages/vitest/src/node/reporters/reported-tasks.ts), [JSON Vitest v5.0.5](https://raw.githubusercontent.com/vitest-dev/vitest/v5.0.5/packages/vitest/src/node/reporters/json.ts), [JSON Playwright v1.64.1](https://raw.githubusercontent.com/microsoft/playwright/v1.64.1/packages/playwright/src/reporters/json.ts), [reportNameSuffix Surefire](https://maven.apache.org/surefire/maven-surefire-plugin/test-mojo.html#reportNameSuffix). Leitura de fontes não comprova flags/binários locais; essa conferência permanece T004 e, para o plugin Java efetivo, o gate Java correspondente.

### Verificações e fronteira desta T003

Revisão sintática: parser PowerShell 5.1, `node --check frontend/tools/reconcile.mjs` e `bash -n frontend/tools/evidence.sh`. Revisão em memória de reconciliação/adaptadores sem iniciar processos de teste, runner ou aplicação. Resultados efetivamente observados, eventuais correções e a revisão final constam de [execution.md](execution.md#t003--infraestrutura-de-evidência-em-2026-11-01); evidência própria em `target/feature010-evidence/20261101-T003-infra-8a26c1e9/`. Não há runner.exit dessas conferências, pois nenhum runner foi executado. Exits das ferramentas e transporte WSL foram capturados separadamente, imediatamente.

T004 mantém os exercícios operacionais com processos inofensivos de sucesso/falha, falta de relatório e erro de escrita, além de npm ci/browsers/versões e flags efetivas. Nenhuma dessas ações foi antecipada. Não há npm ci, browser, typecheck/build, testes da aplicação, Maven ou servidor executado por T003. Histórico da falha npm corrigida em T002 permanece íntegro. Provas Linux e clipboard nativo Windows continuam separadas; T059 pendente. Produção/contratos/main/seleção010/D009-01 e **IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito** preservados.

## T004 — preparação operacional em 2026-11-01

**T004 concluída na plataforma Ubuntu/WSL2 preparada em T001.** [Registro detalhado, causas e Git](execution.md#t004--preparação-operacional-em-2026-11-01). T005–T067 continuam futuras; não há aprovação funcional da jornada por esta preparação.

### Comandos e evidências desta execução

Evidência exclusiva: `target/feature010-evidence/20261101-T004-prep-c47d8a62/`, ignorada pelo Git. Auxiliares/plans/comandos, logs, exits diretos e do pai, relatórios e manifestos permanecem separados por etapa. Executados sequencialmente no mesmo working tree Windows/Ubuntu, sem cópia/clone/movimentação do projeto ou escritas simultâneas entre ambientes.

Antes de executar foram conferidos processos e resultados: Node Windows era o runtime CUA/Codex; nenhum processo da feature Linux ativo, node_modules e cache de browsers ausentes, sem T004 anterior. Não foi encerrado processo alheio. As versões T001 foram reutilizadas; o runtime efetivo do controle confirmou Node 24.22.1 e o npm distribuído 11.19.1 pelo executável/metadado instalado, sem reinstalar ferramentas ou repetir seus comandos de versão.

Na raiz Linux, cada controle usou o lançador recebido e um plano normalized/infra com produtor de descoberta e processo inofensivo, ambos Node. Comandos exatos e planos estão na evidência:

```bash
bash frontend/tools/evidence.sh "$ev010/success.plan.json" 20261101-T004-prep-c47d8a62 control-success-corrected
runnerExit010=$?
```

O mesmo comando foi aplicado sequencialmente aos modos failure, no-report e write-error, com etapas distintas. Nos controles, `ev010` era relativo à raiz; nos auxiliares de instalação, absoluto, sempre apontando à mesma evidência. `controls.sh` copia imediatamente o exit do lançador; o pai PowerShell limpa LASTEXITCODE, copia o exit WSL imediatamente e valida inteiro antes de gravar. Não há pipeline/tee, retry ou operação de compra. Os exits de descoberta/execução são capturados no coordenador antes de gravar logs/arquivar, separados de runner.exit e do transporte.

| Controle operacional | Descoberta | Processo de execução | Runner / pai Bash | Evidência observada |
| --- | --- | --- | --- | --- |
| Sucesso | 0 | 0 | 0 / 0 | Uma identidade descoberta/relatada/passed, sem ausências, extras ou duplicatas; stdout/stderr e manifesto preservados |
| Falha deliberada | 0 | 23 | 1 / 1 | Uma identidade failed, reconciliação não aprovada; relatório e console preservados apesar do exit 23 |
| Relatório ausente | 0 | 0 | 70 / 70 | Processo terminou; result.json não existe; runner não aprova; console/inventário/diagnóstico preservados |
| Erro de escrita deliberado | 0 | 0 | 70 / 70 | Processo criou diretório no caminho execution.stdout.log; open wx retorna EEXIST; relatório e reconciliação permanecem preservados, mas runner falha |

`verify-controls.mjs` retornou **0** e verificou independentemente arquivos/exits, conteúdo, reconciliação e SHA-256/tamanho dos quatro manifestos (24/24/18/19 arquivos, respectivamente). Esses números são arquivos de evidência, não testes. No controle de escrita a reconciliação dos dados é positiva, mas runner/pai 70 impedem aprovação operacional. As 22 verificações em memória T003 são históricas e não foram usadas como substituto destes controles.

### Defeito recebido e correção restrita

A primeira tentativa de sucesso, `control-success-received`, retornou **runner 70 / transporte WSL 70**, com E010_SECRET **antes** de iniciar descoberta/execução. Não existem exits dessas duas ferramentas não iniciadas; não foram convertidos para zero. O exit Git anterior era 0. Causa confirmada no código recebido: git ls-files -z produz delimitadores NUL legítimos e git() enviava a saída inteira ao scanner que recusa NUL.

Correção mínima em [reconcile.mjs](../../frontend/tools/reconcile.mjs): exclusivamente para ls-files -z, separar registros e varrer cada caminho; manter a saída original para montar o inventário. A varredura de logs/relatórios e a recusa de NUL nesses conteúdos permanecem iguais. Após diagnosticar/corrigir, os quatro controles foram executados em diretórios novos, com resultado acima. Tentativa recebida, fonte recebida e históricos T001–T003/T002 npm preservados. Não é RED funcional da aplicação nem falha deliberada do controle.

### Instalação pelo lock e ferramentas efetivas

Com node_modules inicialmente ausente, na pasta frontend foi executado uma única vez:

```bash
NPM_CONFIG_UPDATE_NOTIFIER=false npm ci --strict-peer-deps --engine-strict \
  --no-audit --no-fund --registry=https://registry.npmjs.org/ \
  --userconfig="$ev010/install-linux/npm-user.npmrc" \
  --globalconfig="$ev010/install-linux/npm-global.npmrc" \
  --global=false --workspaces=false --package-lock=true \
  --include=dev --include=optional --fetch-retries=0
npmExit010=$?
```

Os npmrc são dois arquivos vazios distintos, somente nesta evidência. npm ci **0**, transporte WSL **0**, 50 pacotes instalados; não é contagem de testes. Lock antes/depois: SHA-256 `c60fe62095fabb6c48df1f91f0f45e54c3a5bb0de45d18e9959b0830ef25b06c`, igual ao recebido. Sem substituição de pins, force, legacy-peer-deps, atualização npm ou limpeza de cache.

Leitura dos 11 pacotes diretos instalados confirmou versões exatas do manifesto; `npm ls --all --json --offline` retornou **0**, separado da resolução somente do lock feita em T002. CLIs locais tsc/vite/vitest/playwright com --version: **0** cada, versões **7.0.2 / 8.3.5 / 5.0.5 / 1.64.1**. React/DOM 19.3.1, plugin React 6.1.2, lossless-json 4.3.3 e os tipos fixados também coincidem com o manifesto recebido.

Consultas locais --help de TypeScript, vitest list, vitest run, playwright test e playwright install: **0** cada. Conferidas flags de noEmit, config/projeto/filtro, json/staticParse, reporter/outputFile/retry, list/grep/output/retries e instalação. São conferências de CLI/flags e metadados instalados; não executam descoberta de testes da jornada, compilação, typecheck, build ou validação dos proxies. A compatibilidade dos relatórios reais com testes da aplicação será exercitada nos gates posteriores após sua autoria.

### Browsers e dependências necessárias

`./node_modules/.bin/playwright install chromium firefox webkit`: **0**, sem npx, force ou reinstalação de browser disponível; cache inicialmente ausente. O instalador baixou os browsers e sinalizou falta de dependências do host. Helpers de abertura/fechamento vazio, sem app/servidor/clipboard, retornaram inicialmente **1/1/1**: Chromium apontou libasound.so.2, WebKit outras bibliotecas; o registro sanitizado inicial Firefox não inclui nomes de bibliotecas e não permite atribuir uma biblioteca específica. Exit 0 do instalador não foi considerado disponibilidade aprovada.

Preparação local de runtimes necessária à T004 autorizada: selecionadas bibliotecas faltantes pelo mapeamento ubuntu24.04-x64 do Playwright instalado e o grupo de runtime Firefox, com confirmação APT para libgraphene-1.0-0/libwebpmux3. `playwright install-deps --dry-run chromium firefox webkit` retornou **1**, diagnosticando 241 pacotes ausentes na lista completa; não instalou nada. A seleção efetivamente aplicada foi menor e identificada nos planos da evidência. Não foi executado workflow/CI nem alterado o procedimento histórico da seção 6.

Simulação restrita APT: ferramenta **0**, 84 novos e uma atualização transitiva necessária de libevent-core-2.1-7t64, de **2.1.12-stable-9ubuntu2.1** para **2.1.12-stable-9ubuntu2.2**, sem remoções. O gate conservador inicial do auxiliar recusou automaticamente qualquer atualização (helper **1**, ferramenta APT **0**); a dependência de libevent foi então inspecionada e essa atualização específica incluída no plano exato. A nova simulação confirmou exatamente essas 85 alterações, **0**. Comandos estruturados, sem eval/shell de instalação gerado por texto.

APT oficial executou como root da distribuição, pela capacidade WSL já usada em T001, `apt-get --yes --no-install-recommends install` com **cada nome=versão exatos** do plano de 85 alterações: **APT 0 / transporte WSL 0**. Sem upgrade geral, remoções ou reinstalação de ferramentas/pacotes já satisfeitos. Relação completa, versões, dependência libevent, simulações e log estão em `browsers-linux/`. Consulta posterior dpkg-query **0** confirmou as 85 versões/status install ok installed. Java/Node/npm/Wrapper não foram reinstalados nem seus pins alterados.

Após preparar runtimes, novos helpers de disponibilidade retornaram **0/0/0** e abriram/fecharam **Chromium 156.0.8078.4, Firefox 157.0 e WebKit 27.2**. `playwright install --list` **0**, sem novo download. `verify-runtime.mjs` **0** confirmou versões dos pacotes, browsers e flags. Os zeros são exits dos helpers Node; a API de fechamento não forneceu exit nativo separado de cada processo browser, que permanece indisponível para esse detalhe, sem inventar zero.

### Limites e estado

Prova operacional Ubuntu/evidence.sh; evidence.ps1 foi lido integralmente e preservado, com a revisão sintática T003 ainda aplicável. PowerShell Windows atuou como pai/transporte WSL com captura real imediata; não é prova de execução nativa do lançador Windows nem de clipboard. Clipboard Windows/T059 continua independente e pendente. WSL voltou a emitir aviso da sessão systemd de usuário/root, com comandos concluídos e exits separados; nenhum reparo de serviços foi realizado.

Auxiliares tiveram duas falhas de instrumentação documentadas em execution: consulta PowerShell somente leitura e primeiro mapeamento de bibliotecas incompleto. Foram corrigidas antes de interpretar resultados, preservando as tentativas. Não se confundem com os controles deliberados, com o defeito Git/NUL do runner ou com as falhas reais de preparação do host.

Somente T004 marcada nesta execução; **63 tarefas abertas, T005–T067**. Sem src/tests de aplicação criados, typecheck/build, suíte Java, testes de jornada, serviços Java/Vite, banco, CI, stage, commit, push ou PR. Pins/lock/seletores/proxy, produção, contratos, main, seleção010, D009-01 e **IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito** preservados.

## T005 — autoria da fundação exata em 2026-11-01

**T005 concluída somente como autoria.** [Registro e revisão](execution.md#t005--autoria-da-fundação-exata-em-2026-11-01). Não há descoberta/execução F0, RED/GREEN, typecheck/build ou aprovação funcional nesta etapa. T006–T067 permanecem futuras.

Entregues [foundation.test.ts](../../frontend/tests/unit/foundation.test.ts) e [exact.ts](../../frontend/src/domain/exact.ts). A fonte normativa é a T005 e o conjunto [modelo](data-model.md#tipos-e-representação-exata), [codec de consumo](contracts/api-consumption.md#codec-e-capacidades), [complementos da matriz](contracts/validation-matrix.md#cobertura-transversal-e-regressões) e [fronteiras 004](../004-registrar-pedido/contracts/README.md). Os oito grupos escritos cobrem:

| Grupo da autoria U/F0 | Oráculos escritos |
| --- | --- |
| JSON sem perda | Léxicos numéricos antes de Number, expoentes, estruturas/Unicode, string distinta de token numérico, JSON malformado e chaves duplicadas em profundidade, inclusive aliases escapados |
| Serialização exata | IDs acima de 2^53 e máximo Long como tokens inteiros, sem aspas/decimal/perda; strings numéricas continuam strings |
| IDs | Decimal canônico positivo 1..9223372036854775807, sem teto MAX_SAFE_INTEGER; zero/negativo/overflow/coerção rejeitados |
| Quantidade/paginação/totais | Quantidade 1..2147483647; page 0..2147483647; size 1..50; totalElements 0..Long máximo como string, sem truncamento/clamping/default implícito |
| Decimal/expoente e centavos | Conversão exata em BigInt, casas excedentes apenas quando centavos exatos, rejeição de fração de centavo sem arredondar, observação original preservada |
| Confirmação decimal19,2 | String positiva com exatamente duas casas, máximo 99999999999999999.99, incluindo centavos acima de 2^53; inválidos não são normalizados |
| Aritmética | Multiplicação/soma exatas, quantidade máxima, total vazio zero, máximo monetário e overflow de subtotal/total, entradas preservadas |
| Formatação | Decimal canônico com duas casas a partir de BigInt, valores grandes, zero e observações legadas com sinal, sem passar o montante por Number |

Os labels F0-U e IDs neutros J/D/B/W/I/Q/P/S/T/C/M/A/F identificam casos técnicos, não cenários novos da spec nem contagem de testes executados. Expected values são literais independentes; os helpers dos testes apenas verificam/discriminam o resultado. Não há mocks, skips/todos, rede, storage, relógios, browser, dados de senha ou implementação alternativa dos algoritmos no teste.

O contrato exporta ExactResult, ExactFoundation e exact com 13 operações. As assinaturas são importáveis; todas as operações apontam para um único marcador F0_EXACT_CONTRACT_PENDING_T008, que lança somente quando chamado. Não inspeciona argumentos, calcula, faz parse, serializa ou devolve aceites/recusas simuladas. O teste de rejeição exige result.ok false; não aceita qualquer throw como rejeição válida. Esse marcador não é aprovação nem RED funcional. Na futura T007, aplicar a distinção entre preparação/contrato pendente e asserção funcional; não fabricar implementação ou reclassificar erro de módulo como RED para fechar gate.

A conversão decimal de observação do catálogo preserva zero, negativo e valores fora da capacidade de compra quando os centavos são exatos. Elegibilidade de produto é responsabilidade posterior; não regularizar legado. parseOrderMoney e a aritmética de compra têm os limites positivos/decimal19,2 pertinentes. formatCents produz decimal canônico, sem escolher moeda/localização de UI. Nenhuma dessas decisões altera contratos do backend ou regras de senha D009-01; a implementação permanece T008, e types.ts não foi criado.

### Verificações efetivas e execução futura

Antes de conferir os arquivos foram revisados processos/resultados: só Node CUA/Codex no inventário Windows; Linux sem processo da feature concorrente; os dois caminhos T005 não existiam, sem autoria/resultado T005 anterior. T001–T004 reutilizadas sem npm ci, downloads, comandos de versão ou controles repetidos. Instalações/versões/flags e controles de falha anteriores mantêm seu alcance histórico.

No Ubuntu/WSL2, no mesmo working tree, foram executados somente:

```bash
node --check frontend/src/domain/exact.ts
contractExit010=$?
node --check frontend/tests/unit/foundation.test.ts
testSyntaxExit010=$?
```

Ambos retornaram **0**, com logs e exits capturados imediatamente. O auxiliar inspect-contract.mjs importou apenas exact.ts e inspecionou nomes/tipos dos membros: **0**, 13 operações declaradas, **zero operações chamadas**, sem importar o módulo de teste Vitest. Transporte WSL da revisão **0**, separado desses exits. É conferência de sintaxe/importabilidade, sem typecheck de TS/Vitest, descoberta de casos, execução de asserções de domínio ou resultado funcional.

Evidência própria: `target/feature010-evidence/20261101-T005-authoring-b91ac624/`, com identidade/snapshots recebidos, inventário de arquivos/processos, auxiliares, logs/exits e manifesto da revisão. Nenhum runner foi invocado; **não há runner.exit de T005**, nem exit de Vitest/Maven não iniciado. Escritas Windows/Linux foram sequenciais; nenhum projeto copiado/clonado/movido. WSL emitiu o aviso conhecido de início de sessão systemd do usuário; os comandos concluíram conforme exits, sem reparo de serviços.

Sequência preservada: autoria I de T006; descoberta/diagnóstico F0 de T007 após ambas autorias; implementação exata T008; validação conjunta/typecheck/build C0 em T011 após os demais pré-requisitos. O seletor U já configurado continua `npm run test:unit -- tests/unit/foundation.test.ts`; é procedimento **futuro**, não executado agora. Não executar um glob que inclua outras camadas ou antecipar C0. A contagem/inventário reais e a reconciliação pertencem às execuções futuras, sem meta inferida do número de vetores escritos.

Somente T005 marcada nesta execução; **62 abertas, T006–T067**. Lockfile, correção Git/NUL de reconcile.mjs, seletores/proxy/configs, produção, main, seleção010, contratos/históricos, D009-01 e **IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito** preservados. O primeiro runner 70 e os controles 23/1 e 0/70 continuam históricos de infraestrutura, sem conversão em falhas funcionais da aplicação. Clipboard nativo Windows/T059 continua prova separada e pendente. Sem stage, commit, push ou PR.

## T006 — autoria da fundação HTTP em 2026-11-01

**T006 concluída somente como autoria I/F0.** [Registro, comandos e limites](execution.md#t006--autoria-da-fundação-http-em-2026-11-01). Entregues [http-foundation.test.ts](../../frontend/tests/integration/http-foundation.test.ts) e [http.ts](../../frontend/src/api/http.ts). Não há descoberta, execução ou aprovação F0, RED/GREEN, typecheck/build ou prova de proxy vivo nesta tarefa.

Fontes: T006 e suas dependências, [consumo HTTP](contracts/api-consumption.md), [pesquisa](research.md), [matriz](contracts/validation-matrix.md) e a configuração Vite recebida. Preparação T001–T004 e autoria exata T005 reutilizadas. Sem npm ci, downloads, instalação, conferências de versões ou repetição dos controles do runner.

| Família de oráculos escritos | Fronteira observada pelos testes futuros |
| --- | --- |
| URL/query e contexto | Raiz e /api, Long sem coerção, Unicode/espaços/percentual codificados uma vez, sem trim ou descoberta de contexto |
| Cabeçalhos e destino | Origem loopback/contexto explícitos; recusa de destinos/rotas indevidos antes de fetch; credentials omit e redirect error; Bearer somente em rota protegida, nunca em catálogo/login/imagens; corpo já serializado preservado |
| Corpo e erros | text uma vez, codec injetado recebe texto intacto, response.json proibido; HTML/codec recusado/leitura interrompida; URI externa inclusive /api/orders; conteúdo de erro não é reparado nem classificado como rejeição de compra |
| POST sem repetição | Contadores contra retry/fallback após rede, interrupção, redirect, autenticação/erro HTTP, gateway HTML, codec/leitura; relógio falso observa ausência de retry agendado, sem relógio/rede reais |
| Proxy dev/preview | Inspeção da configuração recebida, allowlist ancorada/sem rewrite, assets independentes e callback de erro produzindo JSON 502/path externo; configuração inválida recusa inicialização |

Os testes usam portas controladas com contadores fetch/text/json/codec e observações booleanas. O codec da fixture devolve um objeto opaco fixo: não implementa parse/precisão e não substitui a autoria T005. Só loadEnv de Vite é substituído para não ler dotenv/ambiente pessoal; o cliente sob teste e as regras/configuração não são simulados. Tokens/marcadores são gerados apenas em memória no corpo futuro dos testes; sem payload de senha, spy de argumentos, persistência de credenciais ou impressão de erros de rede. IDs U/H/C/E/N/V/P são rótulos técnicos, não contagem de testes executados ou novos cenários.

http.ts exporta interfaces de transporte, opções/requisição, resultados e createHttpClient. A criação inválida deve recusar sem entregar cliente. A única função concreta é um marcador que lança F0_HTTP_CONTRACT_PENDING_T009, sem examinar entrada, validar, montar URL, fazer I/O ou devolver resultados simulados. T009 implementará o contrato; T008 implementará o codec exato. Erros HTTP JSON são dados de transporte: validação de DTO/envelope e classificação de confirmação/rejeição/incerteza continuam nos gates próprios, inclusive T045.

### Conferências e sequência futura

Processos e resultados pertinentes foram conferidos antes das ferramentas: nenhum processo concorrente da feature e nenhum resultado T006 anterior; runtime CUA/Codex preservado. Escritas sequenciais no mesmo working tree Windows/Ubuntu/WSL2. Evidência própria ignorada: `target/feature010-evidence/20261101-T006-authoring-4d823b7a/`.

No Ubuntu foram usados somente node --check para cada arquivo novo e um auxiliar que importa apenas http.ts, inspecionando o export createHttpClient como função, **sem chamá-la**. Sintaxe inicial **0/0**, importabilidade **0**; após revisar a recusa de configuração na inicialização e helpers, sintaxe final **0/0**. Transportes WSL inicial/final **0/0**, separados dos exits Node. Bash capturou cada `$?` imediatamente; PowerShell capturou imediatamente o exit do transporte antes do arquivamento. Aviso conhecido da sessão systemd não impediu os comandos; sem reparo de serviços. Não houve runner, portanto runner.exit permanece indisponível/não aplicável, sem zero fabricado.

Sintaxe/importabilidade não é descoberta Vitest, verificação de tipos, execução de asserções ou aprovação funcional. Nenhum caso foi efetivamente descoberto/executado nesta autoria; contagem, reconciliação e asserções posteriores interrompidas não foram medidas. Na futura T007, descobrir e executar separadamente os dois arquivos F0 com os seletores U/I já aprovados, registrar inventário real, exits e causas, distinguindo contrato pendente/preparação de falha de comportamento/oráculo. O comando I futuro é `npm run test:integration -- tests/integration/http-foundation.test.ts`, com descoberta, relatórios exclusivos e reconciliação pelo procedimento vigente; **não executado agora**. Não atribuir RED ao marcador ou GREEN à configuração/sintaxe. Typecheck/build e proxy vivo permanecem nos gates posteriores pertinentes, sem antecipar T007–T067.

Somente T006 marcada agora; T001–T005 preservadas, **61 abertas, T007–T067**. Lockfile/pins/seletores/proxy, correção Git/NUL, histórias T001–T005 (incluindo runner inicial 70 e controles deliberados 23/1 e 0/70), main/HEAD/seleção010, produção e contratos anteriores preservados. Esses resultados históricos de infraestrutura não são falhas funcionais da aplicação. D009-01 e **IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito** intactos. Clipboard nativo Windows/T059 continua prova separada, pendente. Sem stage, commit, push ou PR.

### Revisão final T006

Comparação de 467 arquivos recebidos: somente quickstart/tasks/execution alterados; os dois fontes T006 são novos. Fontes T005, lock, pins/configs/seletores/proxy e correção Git/NUL intactos. Prefixos históricos quickstart/execution preservados byte a byte; tasks muda somente caixa T006 e nota de estado. Manifestos T004 (287 arquivos) e T005 (40) conferidos por SHA-256, íntegros. Novos arquivos lidos integralmente, referências locais/âncora T006 e whitespace revisados. git diff --check retornou 0; diff --no-index de tasks retornou 1 esperado pelas alterações, check-ignore dos fontes retornou 1 esperado por não serem ignorados.

O auxiliar de revisão teve duas falhas de instrumentação, sem teste de aplicação: primeiro helper exit 1 ao promover aviso Git LF/CRLF para exceção antes da captura (exit Git indisponível); segundo helper exit 1 por procurar nome de log diferente do gerado. A segunda tentativa sobrescreveu o primeiro log auxiliar de diff, cujo aviso/retorno indisponível permanecem descritos no registro da tentativa e na sessão; não afetou evidências recebidas. Corrigidos tratamento de aviso e nomes exclusivos, terceira revisão exit 0 com exits Git capturados imediatamente. Não são falhas do runner, de descoberta, de oráculo ou da aplicação. Detalhes/limites em execution e nos auxiliares da pasta T006; nenhuma alteração de finais de linha/configuração Git para ocultar aviso.

Git final: branch/HEAD/main/seleção010 mantidos; **2 modificados, 16 não rastreados, nada staged**. Sem impedimento de autoria; 61 tarefas futuras abertas. Sem hooks, stage, commit, push ou PR.

## T007 — diagnóstico F0 em 2026-11-01

**T007 permanece aberta — diagnóstico funcional BLOQUEADO pelos contratos pendentes.** As seleções U e I foram descobertas/executadas sequencialmente pelo runner aprovado, sem alterar os quatro arquivos T005/T006. Os testes carregaram/executaram, mas os marcadores interromperam as asserções de domínio/HTTP. Não é RED funcional nem aprovação F0/C0. [Registro completo](execution.md#t007--diagnóstico-f0-em-2026-11-01).

Evidência exclusiva: `target/feature010-evidence/20261101-T007-F0-7a66af45/`. Os planos unit.plan.json/integration.plan.json têm arquivo/projeto exatos, sem filtro de título, retries 0 recebidos e coleta efetiva `--no-static-parse`. Binário local via Node, sem npx/npm wrapper, instalação, versão ou controles T004 repetidos. Ambiente Ubuntu-24.04/WSL2, mesmo working tree, sem banco/browser/servidor; I contém parametrizações raiz e /api. Versões/pins/flags reaproveitados de T001/T004, com identidade Node/plataforma capturada pelo runner. Escritas Windows/Linux sequenciais.

| Seleção | Descobertos / executados | Aprovados | Falhos no Vitest | Ignorados / error / interrupted (reconciliação) | Ausentes / extras / duplicados | Exits descoberta / Vitest / runner / transporte WSL |
| --- | --- | --- | --- | --- | --- | --- |
| U: foundation.test.ts, projeto unit | 154 / 154 | 0 | 154 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 1 / 1 / 0 |
| I: http-foundation.test.ts, projeto integration | 86 / 86 | 13 | 73 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 1 / 1 / 0 |

Não somar as métricas U/I para anunciar gate conjunto ou cobertura dos 56 cenários. Inventários nominais e parâmetros estão em [U/inventory.json](../../target/feature010-evidence/20261101-T007-F0-7a66af45/unit-f0/inventory.json), [I/inventory.json](../../target/feature010-evidence/20261101-T007-F0-7a66af45/integration-f0/inventory.json) e [diagnóstico caso a caso](../../target/feature010-evidence/20261101-T007-F0-7a66af45/nominal-diagnostic.json). Console e JSON reconciliados: 154/154 folhas U, 86/86 I; as identidades completas dos falhos no stderr também correspondem às dos relatórios. Ambos os manifestos do runner (24 arquivos por etapa) foram conferidos por SHA-256/tamanho.

U: os 154 falhos lançam F0_EXACT_CONTRACT_PENDING_T008 na primeira operação, antes de accepted/rejected/expect; não foram verificadas asserções posteriores de valor, representação, rejeição, serialização, precisão, overflow ou imutabilidade. I: os 73 falhos lançam F0_HTTP_CONTRACT_PENDING_T009 na criação, antes de request e das asserções de transporte/resultado/contadores. V01–V06 também param antes da recusa esperada de configuração; N05 não avança o relógio falso nem verifica ausência de retry. Status failed desses casos não é prova de falha em asserção funcional; status interrupted 0 do runner não significa que todas as asserções internas foram alcançadas.

Os 13 casos I aprovados são P01/P02 em server/preview × raiz/api (8) e recusa P03–P06 parametrizada (5). Exercitam configuração e callback com portas controladas e loadEnv isolado, não servidor/proxy vivo ou HTTP implementado. Preservar essa evidência com esse alcance, sem GREEN global e sem exigir RED artificial para regras já corretas. Não houve falha observada de import/transformação, descoberta, oráculo ou arquivamento; typecheck não foi executado.

Comandos reais: `bash frontend/tools/evidence.sh <plano absoluto> 20261101-T007-F0-7a66af45 unit-f0` e depois `integration-f0`, pelo Ubuntu-24.04. Os planos usam `node node_modules/vitest/vitest.mjs list --config vitest.config.ts --project <unit|integration> <arquivo exato> --no-static-parse --json={evidence}/discovery.json`; execução troca list por run e usa `--reporter=default --reporter=json --outputFile.json={evidence}/result.json`. Não há exit npm: a ferramenta diretamente chamada é Vitest via Node. O coordenador copia spawnSync.status imediatamente antes dos logs/arquivamento; Bash copia o exit do lançador na instrução seguinte e o pai PowerShell copia imediatamente LASTEXITCODE do WSL. Cada etapa tem discovery.tool.exit, execution.tool.exit e runner.exit separados. Transportes 0 demonstram conclusão do helper de captura, sem anular runner 1.

Incidente inicial de instrumentação: o pai tentou distribuição Ubuntu, que não existe; WSL retornou -1/WSL_E_DISTRO_NOT_FOUND antes do helper/runner/testes, sem exit desses processos não iniciados. Corrigido somente para o nome já registrado Ubuntu-24.04; preflight corrigido 0, ps/find 0. Aviso conhecido de sessão systemd mantido, sem reparar serviços. Nenhum teste foi repetido para corrigir isso. Não houve runner 70 nas duas seleções reais. Evidências e incidentes T004/T006 preservados, sem confundi-los com resultado funcional.

Critério ainda não satisfeito: provar a falha das asserções relevantes antes de implementar. Os marcadores não fornecem essa prova, e o pedido impede implementar/remover marcadores ou ajustar oráculos. Registrar o bloqueio é o resultado deste escopo; não fechar T007 nem avançar sua dependente T008. T001–T006 mantidas; **61 abertas, T007–T067**. Sem typecheck/build, Java, browser, suíte completa, instalações, CI, stage, commit, push ou PR. Clipboard nativo Windows continua prova separada; D009-01 e **IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito** preservados.

O JSON nativo não informa numRuntimeErrorTestSuites; esse campo permanece indisponível. error=0/interrupted=0 na tabela são categorias do reconciliador por caso, não contagens nativas independentes de erro de suíte ou de alcance de asserções internas.

## Revisão documental do fechamento T007 em 2026-11-01

**T007 permanece aberta pelo critério literal “provar falha das asserções relevantes antes de implementar”.** Descoberta, execução, inventário nominal, registro causal e exits já estão documentados. Não falta aprovação dos testes nem implementação T008/T009 como requisito adicional: faltam asserções funcionais relevantes exercitadas e falhas, pois os marcadores interromperam o caminho antes delas. Asserções posteriores não foram consideradas executadas por causa de status failed.

Reutilizadas exclusivamente as provas anteriores: U 154 descobertos/executados/falhos, Vitest1/runner1; I 86 descobertos/executados, 13 aprovados/73 falhos, Vitest1/runner1; sem ignorados, omissões, extras ou duplicatas. Os 13 aprovados conservam apenas o alcance de configuração/callback controlados, sem HTTP implementado, proxy vivo ou GREEN F0/C0. Nenhum comando de teste, descoberta, reconciliação ou arquivamento foi repetido.

A [análise do fechamento](execution.md#revisão-documental-do-fechamento-t007-em-2026-11-01) explicita critérios atendidos/não atendidos, causas nominais, asserções interrompidas e encaminhamentos T008/T009. O fluxo formal é acíclico, mas há impasse operacional entre exigir falha de asserções em T007 e os contratos pendentes cuja implementação está nas tarefas dependentes. Isso requer decisão explícita de planejamento; esta revisão não muda a ordem, não dispensa critério e não inicia T008+. Diagnóstico documentado e aprovação funcional continuam estados distintos.

Somente registros documentais atualizados; caixas preservadas: **61 abertas, T007–T067**. Relatórios, exits, fontes, testes, expectativas, lockfile, correção Git/NUL, main/HEAD/seleção010, D009-01 e IV005 preservados. Git: dois modificados, 16 não rastreados, nada staged. Sem stage, commit, push ou PR.

## Ajuste autorizado do critério T007 em 2026-11-01

**T007 marcada somente como diagnóstico concluído.** O pedido atual substituiu a exigência antiga “provar falha das asserções relevantes antes de implementar” por descobrir/executar F0, conferir a reconciliação de inventário/console/relatórios/exits, classificar causas nominalmente e identificar asserções posteriores não alcançadas, encaminhando sua comprovação à validação prevista. [Decisão e conferência dos critérios](execution.md#ajuste-autorizado-do-critério-t007-em-2026-11-01).

Os quatro critérios estão satisfeitos pelas evidências existentes: U 154 descobertos/executados/falhos, Vitest1/runner1; I 86 descobertos/executados, 13 aprovados/73 falhos, Vitest1/runner1; sem ignorados, omissões, extras ou duplicatas. Classificações, asserções interrompidas e encaminhamentos permanecem nos registros nominais anteriores. Não houve nova descoberta, execução, reconciliação ou arquivamento; relatórios/exits e estados históricos nos artefatos não foram reescritos. As seções anteriores de tentativa/revisão, que mantinham T007 aberta pelo critério antigo, continuam como histórico; este ajuste é o estado vigente.

Os marcadores pendentes não comprovam falha de asserções posteriores exercitadas. Os 13 aprovados comprovam somente os casos de configuração/callback controlados, sem HTTP implementado, proxy vivo ou GREEN F0/C0. Concluir T007 não altera Vitest/runner1, aprova implementação ou substitui validação.

**Após T008–T010, T011 deve exercitar e aprovar todas as asserções funcionais F0, inclusive as antes interrompidas**, com a seleção conjunta e reconciliação previstas, além de typecheck/build e conferência dev/preview sem fallback HTML. Nenhum teste, expectativa, cobertura ou critério funcional foi reduzido. A ordem T007 → T008 → T009 → T010 → T011 permanece; esta tarefa não inicia dependentes.

Somente T007 marcada; **60 abertas, T008–T067**. Atualizados apenas tasks/quickstart/execution; fontes, contratos de execução, lockfile, Git/NUL, evidências e históricos preservados. Main/HEAD/seleção010, D009-01 e IV005 intactos; clipboard nativo Windows permanece prova separada. Git: dois modificados, 16 não rastreados, nada staged. Sem stage, commit, push ou PR.

## T008 — implementação da fundação exata em 2026-11-01

**T008 concluída como implementação, sem aprovação funcional F0/C0.** Entregues [exact.ts](../../frontend/src/domain/exact.ts) e [types.ts](../../frontend/src/domain/types.ts), conforme a T008 e os contratos de [tipos exatos](data-model.md#tipos-e-representação-exata), [codec/capacidades](contracts/api-consumption.md#codec-e-capacidades) e [precisão](research.md#r6--precisão). [Registro e limites](execution.md#t008--implementação-da-fundação-exata-em-2026-11-01).

A fachada exact mantém as 13 operações e o resultado discriminado ok/value ou ok=false. ExactResult é reexportado pelo caminho recebido; os retornos validados usam marcas de tipo apagadas em runtime, mantendo strings/number/BigInt. IDs/totalElements são strings canônicas, comparados em BigInt até Long; quantidade/page/size só viram Number após validar integralmente int32/1..50. Sem coerção, parsing parcial, trim, arredondamento ou teto MAX_SAFE_INTEGER para IDs.

JSON usa lossless-json fixado, com tokens numéricos preservados e strings distintas de números; serializer emite BigInt/tokens lossless como números JSON. A biblioteca coalesce duplicatas de valores iguais: uma checagem adicional percorre delimitadores/strings do JSON já validado, com Set por objeto e chaves decodificadas, para recusar também essas duplicatas em profundidade. JSON.parse nativo é usado somente no token textual de uma chave, nunca em payload numérico. Não foi substituído o parser numérico da biblioteca. Diagnósticos externos não expõem conteúdo/causa da entrada.

A serialização recusa valores incompatíveis que poderiam sofrer omissão/coerção, ciclos, callbacks de toJSON e objetos fora de JSON simples. Numbers nativos só são aceitos como inteiros seguros e sem -0; isso impede serializar montantes já convertidos a ponto flutuante como se fossem exatos. Long/valores grandes continuam suportados por texto validado e BigInt/tokens lossless, sem teto de ID baseado em Number. Não converter strings numéricas automaticamente em tokens, nem corrigir 1.0 como ID; a adaptação DTO permanece nas tarefas próprias.

Decimal/expoente é convertido por coeficiente e deslocamento BigInt, sem passar o expoente ou montante por Number, e frações de centavo são recusadas sem arredondar. Zero/sinal/valores observáveis fora da compra continuam representáveis; a observação lossless original não é alterada. Falha de recursos/faixa do runtime ao materializar BigInt retorna conversão indisponível, sem novo limite comercial. Confirmação exige string positiva canônica com duas casas até 99999999999999999.99. Multiplicação/soma usam centavos BigInt, validam operandos e overflow, preservam entradas e admitem total vazio zero. Formatação é decimal canônico exato com duas casas, inclusive observações assinadas, sem locale/moeda.

### Conferências desta implementação e validação futura

T008 não prescreve seleção de execução; foram feitas leitura/revisão de código e tipos, comparação com os oito grupos de oráculos recebidos, conferência das APIs/fontes locais da dependência já instalada e revisão de diff/arquivos novos/links/whitespace. **Não executados** Vitest/list/run, runner, asserções, importabilidade dinâmica, node --check, typecheck, build, browsers ou Maven. Não há novo exit de ferramenta de teste/runner, nem GREEN por revisão estática. Preparação T001–T004/lock reutilizados, sem instalação ou comandos de versão repetidos. Alterações feitas no working tree Windows, sem execução/escrita Linux concorrente ou cópia do projeto.

O diagnóstico T007 permanece integral e histórico: U 154 falhos; I 13 aprovados/73 falhos; Vitest/runner1/1 em ambas as camadas; causas e asserções interrompidas intactas, assim como os incidentes anteriores. O fechamento documental T007 não aprovou esta implementação. **T011 deverá executar a seleção conjunta F0 após T009/T010 e comprovar/exercitar/aprovar todas as asserções antes interrompidas**, além de typecheck/build/dev/preview previstos. Testes, vetores e expectativas recebidos não foram alterados.

Evidência de revisão própria, sem runner: target/feature010-evidence/20261101-T008-exact-ee3b6d90/, com snapshots/identidades recebidos, revisão de fontes/diff e manifesto local. Não reclassifica prova estática Windows como prova funcional Linux ou de clipboard nativo; T059 continua separado. Somente T008 marcada agora; **59 abertas, T009–T067**. Cliente HTTP/T009, UI/T010+ e contratos de execução preservados. Lockfile/pins/seletores/proxy, correção Git/NUL, main/HEAD/seleção010, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — intactos. Sem stage, commit, push ou PR.

## T009 — implementação do cliente HTTP em 2026-11-01

**T009 concluída somente como implementação, com revisão estática; sem aprovação funcional F0/C0.** Entregues [http.ts](../../frontend/src/api/http.ts), [config.ts](../../frontend/src/api/config.ts) e integração de [vite.config.ts](../../frontend/vite.config.ts), conforme [consumo HTTP](contracts/api-consumption.md#origem-contexto-e-transporte). [Registro, revisão e limites](execution.md#t009--implementação-do-cliente-http-em-2026-11-01).

A configuração compartilhada valida origem HTTP(S) loopback explícita e contexto vazio ou /api, sem descoberta/fallback. Rejeita credenciais, query, fragmento e normalização de caminhos na base; admite a barra única de raiz. Cliente fixa essa configuração ao ser criado. Allowlist mantém somente produtos/login/pedidos e os subpaths existentes, com método próprio; query aceita os campos consumidos de catálogo (name/page/size) e consulta própria (page/size), sem transportar credenciais como parâmetros. Pares brutos passam uma vez por URLSearchParams, sem trim, decodificação prévia, coerção numérica ou busca local. Duplicatas/valores textuais não são reinterpretados pelo transporte; capacidades e semântica continuam nos adaptadores/backend.

Fetch recebe credentials omit e redirect error; Accept application/json e Content-Type application/json nos POSTs. Corpo já serializado segue intacto, incluindo IDs/tokens exatos e senha original; sem nova serialização. Bearer transitório só segue nas rotas próprias de pedidos, nunca em catálogo/login/imagens. Uma chamada no máximo, sem timer/retry/interceptor/alternância de contexto ou Idempotency-Key.

Resposta JSON é lida por text uma vez e entregue intacta ao parseJson injetado de T008; sem response.json ou Number do payload. HTML, redirects, leitura/codec ilegíveis são falhas sanitizadas. Exceções não propagam conteúdo, causa, corpo, headers ou credenciais. HTTP 4xx/5xx com JSON parseável permanece dado de transporte: status e path externo da chamada ficam separados do body.path original, inclusive quando divergente. Validação do envelope/DTO e classificação da compra continuam nas tarefas próprias; não há sucesso/recusa/rollback inferidos aqui.

HttpClient.read acrescenta um handle de GET com generation opaca e Promise do resultado; cada leitura tem identidade local independente, sem contador global que invalide outra seleção ou POST. O transporte não aplica resultado em estado/UI. A política de seleção atual e descarte de resultados antigos de catálogo/detalhe permanece em T015, com seus testes anteriores à implementação; nenhum readGeneration.ts ou funcionalidade da história foi implementado agora. Identidade não vai à URL/API/sessão.

Dev/preview reutilizam origem/contexto/allowlist de config.ts; target continua só origem, sem rewrite, redirects ou CORS novo. Base de assets /, appType mpa, portas/host, handler JSON502 com path externo e configuração dos demais runners permanecem. A âncora de fim da allowlist também recusa newline final; não acrescenta rota. A leitura estática dos casos U/H/C/E/N/V/P recebidos foi feita sem alterá-los ou executá-los.

**Não executados nesta tarefa** Vitest/list/run, runner, asserções, importação dinâmica, verificador sintático, typecheck, build, servidor/proxy vivo, browsers ou Maven. T009 não prescreve seleção de execução; não se antecipou T011. Não há exit atual de ferramenta de teste/runner não iniciado. Ambiente preparado/lock reutilizados sem instalações ou versões repetidas. Evidência de revisão Windows, sem runner: target/feature010-evidence/20261101-T009-http-6c320c2b/; não constitui prova funcional Linux/nativa.

T008 exact.ts/types.ts, testes/vetores/expectativas, diagnóstico T007 e seus resultados/exits históricos continuam intactos: U154 falhos, I13 aprovados/73 falhos, Vitest/runner1/1 em ambas camadas. As asserções antes interrompidas continuam obrigatórias em T011 após T010, juntamente com F0 conjunto, typecheck/build e dev/preview sem fallback HTML. Somente T009 marcada; **58 abertas, T010–T067**. Main/HEAD/seleção010, lockfile, correção Git/NUL, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Sem stage, commit, push ou PR.

## T010 — implementação do shell em 2026-11-01

**T010 concluída como implementação com revisão estática, sem aprovação funcional F0/C0.** Criados [main.tsx](../../frontend/src/main.tsx), [App.tsx](../../frontend/src/ui/App.tsx), [navigation.ts](../../frontend/src/ui/navigation.ts), [Status.tsx](../../frontend/src/ui/Status.tsx) e [styles.css](../../frontend/src/ui/styles.css). [Registro, revisão e limites](execution.md#t010--implementação-do-shell-em-2026-11-01).

A entrada já referenciada por index.html monta React/StrictMode e cria uma vez o cliente de T009 com window.location.origin, VITE_API_CONTEXT e o codec exact de T008. Criar o cliente não chama HTTP; o shell não invoca request/read. Assets e fragmentos são independentes do contexto API vazio ou /api. Não há efeito de montagem/navegação/back/forward que envie POST, login, GET ou retry.

Rotas restritas a #/catalog, #/products/{id}, #/cart, #/login e #/confirmation/{localAttemptId}. IDs públicos usam parseId/CanonicalId exatos, sem Number; page/size opcionais usam os validadores/tipos de T008. A rota não aplica defaults de catálogo nem busca local; isso continua em T015. Query de fragmento aceita somente name/page/size, sem duplicatas, e é codificada por URLSearchParams, sem trim do filtro. Essa política de endereço da UI não modifica as regras da query do backend. Chave local de confirmação é opaca, composta por caracteres ASCII não reservados de URL, sem limite comercial novo; não é interpretada como ID de pedido, resultado, titular ou autorização.

Endereço não reconhecido recupera para o catálogo com mensagem fixa, sem ecoar conteúdo. Canonicalização substitui somente a entrada atual, elimina search fora do fragmento e preserva pathname de assets; não encaminha a rota para a API nem limpa sessão. Serialização inclui apenas seleção pública/chave local, nunca token/senha/owner/snapshot. Não se promete apagar entradas anteriores do histórico ou segredos inseridos externamente.

Estrutura com header/nav/main/footer, título da página, link de pular conteúdo, foco no título ao navegar, aria-current, regiões de status/alerta e CSS fluido com quebra de navegação/texto e foco visível. Estados visuais de recuperação unavailable/checking/blocked/ready são entrada de apresentação; não há detector, leitura, reset ou hidratação de armazenamento, que continuam em T028/T029. Padrão unavailable nas áreas que dependem da sessão; nenhuma tela presume carrinho vazio, autenticação ou confirmação pela URL. As páginas ainda sem componentes informam indisponibilidade. Sem formulário/compra/descarte/consulta de histórico implementados.

**Não executados** F0/Vitest/list/run/runner, asserções, typecheck, build, importação dinâmica, verificador sintático, render/browser/proxy vivo, Maven, instalação ou controles anteriores. Somente revisão de fontes/imports locais/contratos, identidades, diff, links e whitespace; não equivale a prova funcional, visual ou certificação de acessibilidade. T011 continua obrigatória para F0 conjunto e todas as asserções antes interrompidas em T007, typecheck/build/dev/preview; os testes de histórias e inspeção nativa/manual permanecem nos gates próprios.

Evidência própria sem runner: target/feature010-evidence/20261101-T010-shell-26bdfa4a/. Fontes recebidos T008/T009, testes/vetores/expectativas, lockfile e os 932 arquivos de evidência anterior preservados. T007 mantém resultados/exits históricos U154 falhos, I13 aprovados/73 falhos, Vitest/runner1/1 em ambas camadas; sem novo exit de ferramenta de teste/runner não iniciado. Somente T010 marcada; **57 abertas, T011–T067**. Main/HEAD/seleção010, Git/NUL, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Sem stage, commit, push ou PR.

## T011 — validação C0 em 2026-11-01

**T011 concluída; C0 aprovado no alcance da fundação.** Executadas as seleções exatas F0, typecheck, builds de cada contexto e controles de proxy Vite vivo, sequencialmente no Ubuntu-24.04/WSL2 preparado. Nenhuma funcionalidade das histórias, backend Java ou jornada de navegador foi validada aqui. [Registro completo e limites](execution.md#t011--validação-c0-em-2026-11-01).

Evidência exclusiva: target/feature010-evidence/20261101-T011-C0-adf1e6ef/. Antes da execução foram conferidos processos/portas/resultados existentes; sem Node/Java ativos ou listeners8080/5173, sem execução C0 pertinente anterior. Ferramentas locais preparadas reutilizadas, sem instalação/versões/controles T004 repetidos. Identidades de 475 fontes recebidos, seleção local e 951 arquivos de evidência histórica preservadas.

| Seleção/verificação atual | Resultado observado | Exit da ferramenta diretamente chamada | Exit do runner |
| --- | --- | --- | --- |
| U/F0, foundation.test.ts | 154 descobertos/reportados/aprovados | descoberta0; Vitest via Node0 | 0 |
| I/F0, http-foundation.test.ts | 86 descobertos/reportados/aprovados; parametrizações raiz/API/dev/preview | descoberta0; Vitest via Node0 | 0 |
| npm run typecheck | tsc --noEmit concluído | npm0 | 0 |
| build raiz, VITE_API_CONTEXT vazio | index/JS/CSS preservados em build-root/output | npm0 | 0 |
| proxy dev raiz | L01–L09 aprovados | serviço: numérico indisponível, SIGTERM próprio | 0 |
| proxy preview raiz | L01–L09 aprovados, build raiz | serviço: numérico indisponível, SIGTERM próprio | 0 |
| build API, VITE_API_CONTEXT=/api | index/JS/CSS preservados em build-api/output | npm0 | 0 |
| proxy dev /api | L01–L09 aprovados | serviço: numérico indisponível, SIGTERM próprio | 0 |
| proxy preview /api | L01–L09 aprovados, build API | serviço: numérico indisponível, SIGTERM próprio | 0 |

F0 usou o runner aprovado evidence.sh/reconcile.mjs com planos unit.plan.json/integration.plan.json do diretório próprio: binário local Node/Vitest, --config vitest.config.ts, --project unit ou integration, arquivo exato, sem filtro de título/retry. Descoberta com --no-static-parse e --json; execução com --reporter=default --reporter=json --outputFile.json. Os destinos pertencem às etapas unit-f0 e integration-f0. Pais capturaram imediatamente os runners em *-runner.parent.exit; transportes WSL0 são registros separados e não constituem aprovação dos testes.

Inventários atuais têm exatamente as mesmas identidades nominais de T007, sem diferenças/omissões/extras/duplicatas, skipped/erros/interrupções. [Reconciliação nominal e encaminhamentos T007](../../target/feature010-evidence/20261101-T011-C0-adf1e6ef/f0-nominal-reconciliation.json) e [identidade conjunta](../../target/feature010-evidence/20261101-T011-C0-adf1e6ef/joint-f0-identity.json). Os dois testes têm os mesmos bytes/SHA-256 de T007. U/I compartilham HEAD e 476 identidades do runner, incluindo seleção local; a revisão ficou estável durante as duas execuções. Console padrão agrega arquivo/contagens, conferidos contra JSON; a correspondência nominal vem de inventário, JSON nativo e results.json, não de nomes que o console não imprime. Cada manifesto de runner foi conferido por tamanho/SHA-256.

Os 154 casos U e os73 casos I antes interrompidos passaram agora, conservando os13 I antes aprovados. Com os corpos de teste inalterados, sem skip/todo/retorno de sucesso antecipado, a conclusão aprovada alcança as expectativas posteriores aplicáveis. Inclui codec/exatidão/rejeição/aritmética/imutabilidade e HTTP/contadores/paths/abort/recusa de configuração/JSON versus HTML/ausência de retry, inclusive N05 com avanço do relógio e verificação de timers. Não há contador nativo por asserção: não se inventou esse número nem numRuntimeErrorTestSuites ausente. Resultados/exits históricos T007 continuam154 falhos U,13 aprovados/73 falhos I, Vitest/runner1/1, sem reescrita ou RED retroativo por marcador.

Typecheck/build e proxy vivo foram capturados pelos auxiliares revisados run-check.mjs/proxy-live.mjs, somente na evidência T011. Comandos reais: npm run typecheck; npm run build -- --outDir <diretório exclusivo build-root/output ou build-api/output>; npm run dev -- --host 127.0.0.1 --port 5173 --strictPort; npm run preview com os mesmos host/porta/strictPort e --outDir do build correspondente. API_PROXY_TARGET=http://127.0.0.1:8080; contexto explícito em cada processo. Foram necessários dois builds porque VITE_API_CONTEXT é incorporado ao cliente pelo Vite; os bundles distintos e seus contextos foram conferidos, sem sobrescrever builds anteriores.

Provas vivas usam processos Vite reais e upstream HTTP controlado8080, sem Java/fixture das histórias. L01–L09 conferem index, JS/CSS independentes da API, URI/query intactos, ID Long textual, erro JSON com path externo, allowlist/404 sem index de fallback, contexto contrário recusado, upstream encerrado produzindo JSON502 e limpeza. Requests incluem Accept de HTML para não mascarar fallback; todos são GET. Cada variante recebeu exatamente3 requests no upstream,0 POST; sem alegar operação de compra, autenticação real ou capacidade funcional do shell. Builds/manifestos e [resumo dos controles](../../target/feature010-evidence/20261101-T011-C0-adf1e6ef/c0-checks-summary.json) preservados. Essas provas de rede são distintas dos ports/callbacks controlados de I/F0.

Exits foram capturados na primeira instrução após processos/eventos, antes de logs/arquivamento, com status numérico validado; ausente permanece indisponível. Os serviços npm/Vite próprios foram encerrados por SIGTERM nos grupos registrados; code=null/signal=SIGTERM não virou zero. Node dos probes retornou0 e foi capturado pelo pai, separadamente. Upstream é servidor interno do probe, sem exit de processo inventado. Pós-inventário ps/ss0 e transporte0 confirmaram ausência de Node/npm/Vite/Java e portas livres. Nenhum processo alheio encerrado.

Incidentes de instrumentação preservados: consulta Windows sem matches retornou agregado1; inline awk perdeu operando/erro de quoting, exit individual indisponível e transporte0 não comprobatório, corrigido por script literal antes de F0; aviso systemd WSL sem reparo. Inspeção opcional do bundle inicialmente assumiu aspas duplas (tool1), mas o minificador usa templates com backticks; reconhecimento da sintaxe corrigido sem mudar o valor esperado, código/teste/critério ou repetir build. Não houve falha de preparação vigente, descoberta, compilação, oráculo ou comportamento nas seleções finais.

Somente quickstart/tasks/execution atualizados; fontes de aplicação, testes, lockfile, Git/NUL e evidências anteriores intactos. Somente T011 marcada; **56 abertas,T012–T067**. Sem Maven, browsers, histórias, CI, instalação, stage, commit, push ou PR. D009-01/IV005, main/HEAD/seleção010 preservados. C0 não aprova integração Java, acessibilidade real, clipboard nativo, produção ou a Feature010 completa.

## T012 — autoria U/I da US1 em 2026-11-01

**T012 concluída somente como autoria.** Criados [U/us1-catalog.test.ts](../../frontend/tests/unit/us1-catalog.test.ts) e [I/us1-catalog.test.ts](../../frontend/tests/integration/us1-catalog.test.ts), conforme [US1](spec.md#user-story-1---encontrar-e-conhecer-produtos-priority-p1), [matriz](contracts/validation-matrix.md#cenários-individuais), contrato de catálogo006 e detalhe002. [Registro, contratos locais e limites](execution.md#t012--autoria-ui-da-us1-em-2026-11-01).

Inventário **textual estático**, sem carregar testes:9 posições U/US1.7;52 casos-base I×dois contextos (raiz e/api),104 posições I/US1.1–8. Não são testes descobertos/executados/aprovados, nem meta para o runner futuro. [Inventário de autoria final](../../target/feature010-evidence/20261101-T012-authoring-0eae9a54/static-authorship-inventory.final.json). IDs neutros G/C/L/E/F/S/D/V identificam oráculos e parametrizações, sem dados sensíveis nos títulos.

| Cenário/camada exigida em T012 | Oráculos escritos |
| --- | --- |
| US1.1 I | default0/12,12 produtos conhecidos/campos exatos e somente GET público |
| US1.2 I | cinco correspondências2/2/1, ordem/IDs/totais do backend; vetor separado de TotalElements Long acima de2^53 |
| US1.3 I | caixa/acento/espaços externos e internos/%/_/barra/mais/percentual literal, query uma vez, resposta conhecida sem busca local |
| US1.4 I | vazio bem-sucedido distinto de falha, página além preservando totais e seleção |
| US1.5 I | detalhe fora do filtro/página, ID Long exato, descrição/imagem/categorias; DTO incompatível não é reparado |
| US1.6 I | 404 contratual utilizável versus path/status/categoria divergente, rede/HTML/JSON/500/corpo ilegível, repetição deliberada só GET, sem sucesso parcial ou preço0 inventado |
| US1.7 U/I | A após B, página B ainda carregando, detalhe com abort ineficaz, erro antigo, gerações independentes/invalidação/novo documento e snapshots recebidos preservados |
| US1.8 I | preço0, categorias vazias/legado fora da escrita, léxico preservado, fração de centavo/fora da compra sem arredondar ou regularizar |

Os corpos esperados são literais independentes da implementação futura; os helpers apenas empacotam fixtures/observam transporte/discriminam resultados. Não há algoritmo alternativo de busca, ordenação, geração, parse monetário ou projeção para satisfazer os testes. I referencia o codec e cliente reais de C0; o FetchPort controlado devolve respostas conhecidas e promises adiadas. As comparações de queries aceitam ordem de parâmetros e defaults omitidos ou explícitos, preservando valores brutos após uma decodificação, sem transformar o filtro localmente.

Todos os casos I preveem guardas de destino/query/headers/credentials/redirect,0 chamadas de escrita HTTP,0 gravações/remoções/limpezas em storage e preservação de um estado recebido congelado. A fixture de storage é somente guarda de teste; não define o envelope/chave de T028 nem implementa carrinho/hidratação. A preservação do carrinho real da UI e demais provas B/R/J continuam nos gates próprios. Marcadores transitórios de falha só são comparados por booleano, sem eco/digest; exceções de operação são substituídas por mensagem fixa no teste.

**Providers não criados.** Imports diretos apontam para products.ts/readGeneration.ts futuros de T015, ausentes no recebimento e nesta entrega. Protocolos locais esperados estão nos cabeçalhos dos testes: createProducts(http).list/detail, resultados discriminados e createReadGeneration.begin/complete/invalidate/snapshot. Não são novos contratos do backend, implementação, mock de regra, declaração de módulo ou shim importável. Se ainda ausentes na preparação de T014, registrar BLOQUEADO por import/preparação, sem chamar isso de RED ou criar provider sem autorização. Esta autoria não muda a ordem/dependências nem autoriza iniciar T013–T067.

C0 aprovado T011 reutilizado como fundação recebida: U/F0 154/154,I/F0 86/86,typecheck/builds e quatro proxies vivos com upstream controlado, sem backend Java/jornada real. Fontes/dependências/lock/configuração anteriores não mudaram. Não foram repetidas essas verificações. Typecheck de T011 pertence à sua revisão; os imports/testes novos ainda não têm aprovação sintática/de tipos/importabilidade e não herdam esse resultado.

**Não executados** descoberta/Vitest/runner, providers, typecheck/build, importação dinâmica/parser de código, browser/proxy vivo, Maven, instalação, inventários de processos/portas ou controles anteriores. Não há RED/GREEN ou exit de teste/runner atual; os históricos indisponíveis permanecem indisponíveis, inclusive serviços T011 por SIGTERM. Evidência de revisão Windows: target/feature010-evidence/20261101-T012-authoring-0eae9a54/, com snapshots/identidades, inventário textual e revisão, sem runner.

Somente T012 marcada; **55 abertas,T013–T067**. Implementação/testes anteriores,1170 arquivos de evidências históricas, lockfile, Git/NUL, main/HEAD/seleção010, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Sem stage, commit, push ou PR.

## T013 — autoria B da US1 em 2026-11-01

**T013 concluída somente como autoria.** Criado [browser-controlled/us1-catalog.spec.ts](../../frontend/tests/browser-controlled/us1-catalog.spec.ts), conforme US1.1–8, [matriz](contracts/validation-matrix.md#cenários-individuais) e [comportamento aprovado](contracts/consumer-behavior.md#navegação-e-apresentação). [Registro, oráculos e limites](execution.md#t013--autoria-b-da-us1-em-2026-11-01).

Inventário **textual**, sem carregar arquivo ou configuração:36 casos-base,108 posições previstas nos projetos recebidos controlled-chromium/controlled-firefox/controlled-webkit, por contexto configurado. Não são testes descobertos/executados nem meta de aprovação. [Inventário estático](../../target/feature010-evidence/20261101-T013-authoring-0d424c6b/static-authorship-inventory.json). Contexto vem de metadata.apiContext, vazio ou/api, uma variante por invocação futura com as variáveis aprovadas coincidentes; não se duplica contexto dentro do arquivo nem se altera Playwright para coletá-lo.

| Família escrita | Oráculos B |
| --- | --- |
| B01/B02 |12 produtos/default0/12, campos e carregamento anunciado antes da resposta |
| B03 |cinco correspondências2/2/1, ordem/totais/preços conhecidos e navegação anterior/próxima |
| Q01–Q09/B04/B05 |filtro literal/caixa/acento/espaços/%/_/barra/mais/percentual já formado; mudança de filtro reinicia página0; vazio preparado sem busca local |
| B06/B07 |vazio bem-sucedido versus página além com totais positivos, sem confusão com falha |
| B08/B09/B17 |detalhe fora da página, ID Long exato, campos/categorias/carregamento e back/forward somente leitura |
| B10/B11/B12/E01–E05 |404 utilizável versus rede/HTML/JSON/500/path inválido; repetição deliberada GET; falha real de imagem preservando nome/preço/link |
| B13–B15 |A após B em filtro/página/detalhe, com consumo do corpo tardio observado e abort ineficaz |
| L01–L03 |legado/preço0/fração de centavo/fora da compra e categorias vazias legíveis, inelegibilidade perceptível sem regularização |
| B16/V01–V02 |teclado, rótulos/status/foco e controles em320/1280 CSS px, sem alegar certificação ou dispositivo físico |

Respostas de API são literais conhecidas, sem algoritmo de busca/ordenação/cálculo derivado do SUT. A aplicação/documento/assets continuam reais quando o teste for executado; não há fulfill de HTML/componentes para substituir UI ausente. Rotas impedem escritas HTTP e chamadas não previstas; os oráculos exigem0 mutações, ausência de Bearer/Cookie em público/imagens e0 alterações do estado de teste recebido. Não há limite artificial de um GET por montagem: duplicatas de leitura idempotente usam a mesma resposta conhecida.

Somente nos três casos de corrida, o observador de Fetch preserva transporte/corpo reais e torna o cancelamento ineficaz; exige consumo textual de A e passagem por frames antes da comparação final com B. Não fornece implementação de geração nem usa resultado cancelado como prova de descarte tardio. Storage nativo é observado/encaminhado após semeadura de sentinel opaco, sem implementar envelope ou hidratação T028. Mudanças entre seleções usam fragmentos, preservando o documento/probe.

Locators por papéis/rótulos descrevem o contrato semântico local da futura UI: lista Produtos, artigos/títulos dos produtos, busca e tamanho de página, anterior/próxima, links de detalhes e regiões live. Não dependem de classes CSS e não alteram requisito/contrato de backend. Falha de imagem é observada pelo evento requestfailed, mantendo os textos e link; não se exige uma frase específica de fallback.

**Não executados** discovery/list, Playwright/browser/webServer, providers, Vitest/F0/F1, runner, typecheck/build/parser/importação dinâmica, proxy vivo, Java/Maven, instalação ou inventários de processos/portas. Sem RED/GREEN ou exit atual de teste/runner; revisão textual não aprova sintaxe/tipos/serialização de callbacks/render/acessibilidade. Configuração recebida permanece retries0, sem trace/HAR/video/screenshots/storageState/anexos. Provas de clipboard/manual/Java e jornada real continuam separadas.

T012 foi preservada byte a byte:9 casos U/104 posições I exclusivamente estáticas. products.ts/readGeneration.ts e componentes funcionais de catálogo/detalhe continuam futuros, sem stub/shim/marcador de sucesso. Se faltarem imports/componentes/servidor no preparo de T014, registrar BLOQUEADO de preparação, nunca RED funcional; a autoria não altera dependências ou inicia essa etapa.

C0 reutilizado como base histórica pertinente, sem repetição e sem extensão de seu typecheck aos testes novos: U/F0 154/154,I/F0 86/86,builds/proxy raiz/API dev/preview com upstream controlado. Não equivale a backend Java ou navegador real da jornada. Evidência própria de revisão Windows: target/feature010-evidence/20261101-T013-authoring-0d424c6b/. Somente T013 marcada; **54 abertas,T014–T067**. Implementação/testes recebidos, lockfile, Git/NUL e1191 arquivos de evidência histórica preservados, inclusive exits indisponíveis. Main/HEAD/seleção010, D009-01 e IV005 intactos. Sem stage, commit, push ou PR.

## T014 — diagnóstico F1 bloqueado em 2026-11-01

**T014 permanece aberta — BLOQUEADO de preparação, sem RED/GREEN.** Diagnóstico exclusivo F1, anterior à implementação US1. Ausentes products.ts/readGeneration.ts (imports T012/T015) e Catalog.tsx/ProductDetails.tsx (T015/T016); App conserva o shell recebido, com consulta indisponível. Nenhum provider, componente, marcador, substituto, teste ou expectativa foi criado/alterado para fabricar resultado. [Registro completo](execution.md#t014--diagnóstico-f1-bloqueado-em-2026-11-01).

Ambiente Ubuntu-24.04/WSL2 preparado, mesmo working tree, sem instalações ou repetição de C0. Consultados processos/portas/resultados antes das seleções; nenhum runner F1 reaproveitável, Node/Java Linux de teste ativo ou listener8080/5173 encontrado. Processos Windows preexistentes foram preservados. Sequência: coleta U pelo runner aprovado; preservação/conferência; coleta I pelo runner; preservação/conferência; listagem B raiz, correção de argumentos em etapa nova, listagem B raiz e depois/API. Nenhum browser/webServer/backend iniciou.

| Seleção/etapa | Descoberta e execução observadas | Exit ferramenta | Exit runner | Transporte WSL |
| --- | --- | --- | --- | --- |
| U/F1 | Coleta abortada: ERR_MODULE_NOT_FOUND readGeneration, linha10; sem inventário/resultado | Vitest list1; run não iniciado |70; pai70 |0 |
| I/F1 | Coleta abortada: ERR_MODULE_NOT_FOUND products, linha16; readGeneration também ausente estaticamente; sem inventário/resultado | Vitest list1; run não iniciado |70; pai70 |0 |
| B raiz, tentativa inicial | CLI tomou arquivo como valor de --project; sem inventário | Playwright list1 | não iniciado |1 |
| B raiz, argumentos corrigidos |108 listados=36 por controlled-chromium/firefox/webkit;0 executados | Playwright list0 | não iniciado |0 |
| B/API |108 listados=36 por controlled-chromium/firefox/webkit;0 executados | Playwright list0 | não iniciado |0 |

9 U/104 I permanecem **inventário estático**, não0/9 ou0/104 de execução. Não há descoberta completa para conferir omissões/extras/duplicatas U/I; console identifica somente erro de import. B teve reconciliação de arquivo/título/projeto/contexto entre autoria, console e JSON, sem omissões/extras/duplicatas. O JSON de --list tem results vazios e stats.skipped108; isso é representação de listagem, não resultado de skip funcional. Os projetos real-* em config são metadados recebidos; nenhuma folha R foi selecionada. [Reconciliação B](../../target/feature010-evidence/20261101-T014-F1-400ab486/browser-nominal-reconciliation.json).

Execução B não iniciada: a ausência conhecida de componentes e integração não satisfaz preparação para avaliar comportamento US1. Não se provocaram108 timeouts por contexto para chamar ausência de UI de RED. Todos os oráculos funcionais F1, inclusive zero escrita, precisão, A após B, imagem/teclado/status e preservação do estado, continuam não alcançados. [U/I previstos não coletados](../../target/feature010-evidence/20261101-T014-F1-400ab486/ui-unreached-static-positions.json) e [B descobertos não executados](../../target/feature010-evidence/20261101-T014-F1-400ab486/browser-unreached-discovered-positions.json). Falha de preparação não prova defeito de oráculo/comportamento.

Comandos/planos/console/exits exclusivos em target/feature010-evidence/20261101-T014-F1-400ab486/. U/I usam evidence.sh/reconcile.mjs recebidos, binário local Node/Vitest e arquivo/projeto exatos, --no-static-parse, sem filtro/retry. B usa CLI local somente test --list --reporter=json, arquivo exato antes de --project=controlled-chromium/firefox/webkit, variáveis consumer/Vite coincidentes em cada contexto; nenhuma execução do runner B foi simulada. Exits nativos e dos pais foram capturados imediatamente antes do arquivamento; exit de run não iniciado permanece indisponível/não aplicável, sem arquivo falso runner.exit para B.

A chamada direta de check-prerequisites.ps1 retornou FEATURE_DIR/documentos; por executar no mesmo PowerShell, não tem exit nativo próprio. O LASTEXITCODE0 inicialmente exibido era herdado da consulta Git, não é aprovação/exit desse script e fica corrigido como indisponível em prerequisite-invocation-note.json, sem repetição. Aviso conhecido de sessão systemd WSL foi preservado, sem reparo. Falha inicial de argumentos B preservada em browser-initial-instrumentation.json; corrigida somente a instrumentação local da nova etapa, sem editar package/config/teste.

C0 reutilizado no alcance histórico:22 fontes frontend de sua identidade permanecem iguais, incluindo implementação/lock/config/runners/F0. U154/154,I86/86, typecheck/builds e proxies vivos raiz/API dev/preview de T011 não foram repetidos nem estendidos aos testes novos, ao Java ou à jornada real. Preservados T012/T013,478 fontes recebidos salvo os três registros documentais e1216 evidências históricas, inclusive incidentes/exits indisponíveis. Nenhum serviço de teste precisou ser encerrado; pós-conferência sem Node/Java/browser Linux da seleção ou listeners8080/5173. T014–T067 seguem abertas (54); critérios e dependências intactos. Main/HEAD/seleção010, D009-01 e IV005 preservados. Sem stage, commit, push ou PR.

Impasse de dependência mantido: módulos/componentes são entregas T015/T016 posteriores a T014; este diagnóstico não autoriza implementá-los ou alterar o critério. Uma resolução posterior autorizada é necessária antes de repetir F1 e fechar T014. Revisão final/Git em execution.md; nenhuma checkbox foi alterada.

## Ajuste autorizado do critério T014 em 2026-11-02

**Somente T014 marcada como diagnóstico documental concluído; F1/C1 não aprovado.** O pedido desta data autoriza substituir exclusivamente a exigência diagnóstica que dependia de artefatos atribuídos à implementação posterior. [Decisão e conferência dos critérios](execution.md#ajuste-autorizado-do-critério-t014-em-2026-11-02). Os relatos anteriores de T014 aberta/BLOQUEADA permanecem como histórico do critério então vigente, sem reescrita de resultados ou exits.

O critério anterior exigia execução e falha funcional esperada ou regra já correta antes de T015/T016. U/I importam readGeneration.ts/products.ts de T015; B depende de Catalog.tsx e de ProductDetails.tsx/integração de T015/T016. Assim, as asserções não podiam ser alcançadas nesse estado. O critério específico revisado admite o registro comprovado desses impedimentos, com seleções, resultados/exits existentes, classificação de preparação, distinção autoria/descoberta/execução e identificação das asserções não alcançadas. Ausência de módulo/componente/servidor continua sem constituir RED; não se exige fabricar substituto para fechar diagnóstico.

Reutilizados somente os registros de target/feature010-evidence/20261101-T014-F1-400ab486/: U coleta interrompida em readGeneration, ferramenta1/runner70; I interrompida em products, ferramenta1/runner70; B raiz/API com108 identidades listadas por contexto,36 por projeto controlled, nenhuma executada. Os9 U/104 I continuam estáticos. Tentativa B inicial com erro de argumentos, ferramenta1/transporte1, preservada separadamente das listagens corrigidas. Exits de processos não iniciados continuam indisponíveis/não aplicáveis. Nenhum desses resultados foi convertido em sucesso, RED ou GREEN funcional.

**Obrigação de T017/C1 após T015/T016**, sem reduzir o aceite US1.1–8: descobrir U/I efetivamente e reconciliar arquivo/título/projeto/contexto/parametrizações; executar integralmente as seleções F1 sem filtro de título, incluindo I nos dois contextos e B em raiz e/api nos três projetos controlled aprovados; reconciliar descoberta/console/relatórios/exits e exercitar/aprovar todas as asserções antes não alcançadas, inclusive hooks, preservação do estado e zero escrita. Os inventários estáticos e --list B não substituem execução. Mantidas as demais verificações/regressões previstas, F0 condicionado a mudança de dependências e R reservado a T058. Nenhuma obrigação funcional foi dispensada.

Revisão exclusivamente documental: leitura dos registros existentes e ajuste de tasks/quickstart/execution. Sem novas execuções de testes, descobertas, reconciliações, arquivamentos, instalações, fontes ou evidências alteradas; T015 não iniciada. Somente T014 marcada; **53 abertas, T015–T067**. Raiz/branch/HEAD/main/seleção010, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Git:2 modificados,26 não rastreados,nada staged. Sem stage, commit, push ou PR.

## T015 — implementação do catálogo em 2026-11-02

**T015 concluída como implementação, sem GREEN F1/C1.** Criados [products.ts](../../frontend/src/api/products.ts), [readGeneration.ts](../../frontend/src/domain/readGeneration.ts) e [Catalog.tsx](../../frontend/src/ui/Catalog.tsx). [Registro e limites](execution.md#t015--implementação-do-catálogo-em-2026-11-02). Somente T015 marcada; **52 abertas, T016–T067**.

products.ts realiza o protocolo local recebido em T012: createProducts(http).list(selection, options) e .detail(id, options), sobre HttpClient.read de T009, sem transporte/codec paralelo. Consulta pública com defaults0/12, validação integral de página/size1..50 pela fundação exata, filtro bruto sem trim/normalização/busca local e query codificada pelo HTTP existente. DTOs lossless validados integralmente, IDs/TotalElements textuais exatos, páginas limitadas e preço com léxico/centavos BigInt quando representável exatamente. Mantém ordem e totais do backend, inclusive página vazia além do conjunto; não calcula totais nem reordena. Falha não produz dados parciais/vazio/preço inventado. Detalhe GET independente do filtro, categorias únicas e404 utilizável com status/categoria/mensagem/path externo coerentes; HTML/rede/corpo ilegível/path divergente permanecem falha sanitizada. Elegibilidade do preço é apenas observação local, sem autorização de compra.

readGeneration usa tickets Symbol em memória por instância/seleção; nova seleção/repetição/invalidação aposenta o ticket anterior, sem contador global ou dependência de abort eficaz. Snapshots externos congelados são substituídos sem mutar dados recebidos. Catalog reutiliza Status, routeHref, tipos e formatação exata; busca deliberada e tamanho1..50 reiniciam página0, anterior/próxima preservam filtro e totais. Loading, vazio e falha ficam separados; repetição manual só GET. Guarda de seleção também na renderização impede projetar dados antigos enquanto o efeito muda. Imagem com alternativa/falha preserva textos/preço/link; controles rotulados, lista/artigos e estados live, estilos locais flex/grid sem mudar a folha global. Nenhuma escrita de storage/carrinho, autenticação ou POST é implementada.

**Fronteira T016 preservada:** ProductDetails.tsx não criado e App.tsx não alterado. Catalog exporta props http:HttpClient e route:Extract<Route,{kind:'catalog'}>; o shell continuará proprietário da navegação/foco e conectará o componente em T016. A presença do adaptador .detail é parte de products.ts/T015 e do contrato T012, sem tela de detalhe antecipada. O shell recebido ainda apresenta consulta indisponível; esta entrega não declara catálogo navegável já integrado.

Verificações desta tarefa: leitura/revisão de contratos006/002/010, testes recebidos U/I/B, interfaces T008–T010 e tipos locais React, imports/referências, diff/arquivos novos/whitespace e preservação de fontes/evidências. T015 não prescreve seleção de execução: **não executados** Vitest/list/run, Playwright, runner, importação dinâmica/verificador sintático, typecheck/build, proxy vivo, browser, Java/Maven ou instalações. Revisão estática não aprova sintaxe/tipos/importabilidade/render/acessibilidade. Pré-requisitos Spec Kit chamados em processo PowerShell separado: exit numérico0 real, distinto do incidente histórico T014; checklist16/16,0 abertos. Nenhum processo de teste/serviço iniciou ou foi encerrado; sem necessidade de inventário operacional antes de uma execução que não foi iniciada.

T014 preservado como histórico: imports ausentes, ferramenta1/runner70 em U/I,9 U/104 I estáticos, B108 listados por contexto sem execução e tentativa inicial B de argumentos separada. Criar os módulos não altera resultados/exits históricos nem comprova importabilidade atual. Fechamento documental T014 não aprovou F1. **T017 deverá descobrir/reconciliar U/I efetivamente, executar integralmente F1, incluindo B raiz/API × controlled-chromium/firefox/webkit, exercitar/aprovar todas as asserções antes não alcançadas e cumprir as regressões previstas.** C0 histórico reutilizado sem repetição/extensão aos arquivos novos; F0 condicional às dependências e R nos gates próprios.

Evidência de revisão estática exclusiva: target/feature010-evidence/20261102-T015-implementation-fa7967ba/, sem runner funcional. Preservados testes/vetores/expectativas,478 fontes recebidos salvo os três registros documentais,1350 arquivos de evidência histórica, lockfile/configuração, Git/NUL, main/HEAD/seleção010, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito. Sem stage, commit, push ou PR.

Revisão final: links/imports locais/whitespace e preservação conferidos; git diff --check0. Auxiliar PowerShell inicial exit1 por aspas no regex foi corrigido, sem executar código da aplicação ou alterar testes; incidente e correção registrados em execution. Git final:2 modificados,29 não rastreados,nada staged. Somente T015 marcada;15 marcadas/52 abertas.

## T016 — implementação dos detalhes em 2026-11-02

**T016 concluída como implementação, sem GREEN F1/C1.** Criado [ProductDetails.tsx](../../frontend/src/ui/ProductDetails.tsx) e alterado [App.tsx](../../frontend/src/ui/App.tsx) para conectar catálogo e detalhe públicos. [Registro completo](execution.md#t016--implementação-dos-detalhes-em-2026-11-02). Somente T016 marcada nesta execução; **51 abertas, T017–T067**, nenhuma iniciada.

ProductDetails recebe o HttpClient existente e a rota de produto validada pelo shell. Usa createProducts(http).detail com o ID textual exato, sem consultar catálogo ou transportar filtro/página. Nome, ID, descrição, imagem, preço e categorias vêm do adaptador T015; categorias únicas são validadas nele, sem reparação local. Preço usa centavos/formatação exata quando disponíveis e o léxico original quando não representável; zero/legado/sem categorias continuam legíveis, com inelegibilidade sinalizada sem regularizar nem prometer compra. Carregamento, sucesso,404 utilizável e falha têm estados separados; repetição é deliberada e somente de GET. Tickets readGeneration e guarda do ID na renderização descartam respostas antigas, independentemente do abort. Imagem indisponível preserva os textos e valores.

App passa api.client somente após api.ok, conectando Catalog e ProductDetails nos ramos públicos existentes. Mantém navegação/hash/back/forward, título/foco/landmarks, recuperação de endereço inválido e os gates/avisos de sessão recebidos. Nenhuma alteração de T015, testes, vetores, expectativas, lockfile, transporte, navegação compartilhada ou CSS foi necessária. Sem implementação de carrinho, autenticação, confirmação, storage ou novas operações de escrita.

Verificações executadas: pré-requisitos Spec Kit em processo PowerShell separado (exit numérico0), checklist16/16 somente lido, revisão estática integral dos dois fontes, diff contra o App recebido,15 referências locais de imports existentes, links/âncoras/whitespace e comparação de preservação. git diff --check0. O exit1 de git diff --no-index indica diferença esperada; não é falha funcional. Avisos Git de LF/CRLF não motivaram alteração de configuração. Evidência própria de revisão estática em target/feature010-evidence/20261102-T016-implementation-e48e9b43/; não há runner funcional ou novos relatórios de teste.

T016 não prescreve execução de seleção. Não executados Vitest/list/run, Playwright/list/browser/webServer, typecheck/build, parser/importação de TypeScript, proxy vivo, Java/Maven ou instalação. Nenhum serviço/teste foi iniciado ou encerrado; exits dessas ferramentas e do runner são não aplicáveis, sem zeros inventados. Não houve execução que exigisse inventário operacional prévio de processos/portas. Ambiente preparado conservado sem reinstalação. Revisão estática não comprova tipos/importabilidade, renderização, acessibilidade, ausência de escrita em execução ou aceitação US1.

**T017 permanece integralmente pendente:** descoberta/reconciliação efetiva U/I; execução integral F1 sem filtro de título, incluindo I raiz/API e B raiz/API × controlled-chromium/firefox/webkit; exercício/aprovação de todas as asserções antes não alcançadas, inclusive hooks/ausência de escrita, e demais verificações/regressões previstas. C0 histórico não foi repetido nem estendido aos novos fontes; eventual regressão F0 deverá considerar as dependências alteradas pela integração. R continua nos gates próprios. T014 e seus impedimentos/exits1/70, B somente listado, incidentes de auxiliares e correção Git/NUL permanecem históricos intactos.

Preservados main/HEAD/seleção010, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito. Git final:2 modificados,30 não rastreados,nada staged;16 tarefas marcadas/51 abertas. Sem stage, commit, push ou PR.

Revisão de preservação:481 fontes recebidos conferidos (somente App e os três registros alterados),1371 arquivos de evidência anterior intactos e prefixos históricos preservados. O auxiliar inicial de comparação falhou (exit1, array JSON aninhado no PowerShell); corrigido apenas o auxiliar, nova comparação exit0. Incidente e causa em execution.md e preservation-review-initial-incident.json; não foi falha funcional ou mudança dos testes.

## T017 — validação C1 em 2026-11-02

**T017 concluída; C1 aprovado no alcance U/I/B controlado da US1.** Execuções sequenciais, sem filtro de título/retry e sem alteração de implementação, testes, vetores, expectativas, lockfile ou configuração. [Registro completo](execution.md#t017--validação-c1-em-2026-11-02). Somente T017 marcada; **50 abertas, T018–T067**, nenhuma iniciada.

Evidência exclusiva: target/feature010-evidence/20261102-T017-C1-76b74ad1/. Confirmados raiz/branch010/HEAD365fbe3cbfb7222057b6a71738a023829ee1d285/main6b90e6f44ae2d0f407e7f6efd484a485c560922d/seleção010; recebidos2 modificados,30 não rastreados,nada staged e16 marcadas/51 abertas. Checklist16/16 somente lido; pré-requisitos em processo PowerShell separado: ferramenta0. Processos/portas/resultados anteriores conferidos antes das seleções; nenhum teste/serviço pertinente ativo ou listener8080/5173 em Windows/Ubuntu. Node Windows alheio preservado. Preparação T001/T004 reutilizada sem instalação. Não havia aceitação F1 aplicável: T014 era diagnóstico, T015/T016 revisão estática.

| Seleção/contexto/projeto | Descobertos | Executados | Aprovados |
| --- | --- | --- | --- |
| U/F1, unit, sem contexto | 9 | 9 | 9 |
| I/F1, integration, raiz | 52 | 52 | 52 |
| I/F1, integration, /api | 52 | 52 | 52 |
| B/F1 raiz, controlled-chromium | 36 | 36 | 36 |
| B/F1 raiz, controlled-firefox | 36 | 36 | 36 |
| B/F1 raiz, controlled-webkit | 36 | 36 | 36 |
| B/F1 /api, controlled-chromium | 36 | 36 | 36 |
| B/F1 /api, controlled-firefox | 36 | 36 | 36 |
| B/F1 /api, controlled-webkit | 36 | 36 | 36 |

U/I foram descobertos efetivamente por Vitest list --no-static-parse; I executou104 posições em uma seleção, com52 por contexto. B executou108 identidades por contexto em invocações separadas,36 por projeto; listagem anterior não foi usada como execução. Nenhuma omissão, extra, duplicata, falha, erro, skipped ou interrupção. [Reconciliação nominal atual](../../target/feature010-evidence/20261102-T017-C1-76b74ad1/f1-nominal-reconciliation.json) e [resolução das asserções de T014](../../target/feature010-evidence/20261102-T017-C1-76b74ad1/t014-interrupted-assertions-resolution.json). Não se somam camadas como uma única contagem de testes.

Nas quatro etapas funcionais, descoberta0, ferramenta Vitest/Playwright via Node0, runner0, pai0 e transporte WSL0, capturados separadamente. Planos unit.plan.json/integration.plan.json/browser-root.plan.json/browser-api.plan.json e comandos efetivos preservados. evidence.sh/reconcile.mjs recebidos reutilizados sem alteração; identidades das fontes iguais nas quatro etapas. Console Vitest agrega arquivo/contagens; nomes vêm dos inventários/JSON. Console B conferido nominalmente:108 linhas por contexto com projeto/título, além dos totais. Manifestos dos quatro runners e SHA-256/tamanhos dos artefatos dos dois builds conferidos.

Ordem executada: U/F1 → I/F1 → npm run typecheck → build raiz → build /api → B/F1 raiz → B/F1 /api. Typecheck e os dois builds atuais: npm0/runner0/pai0/transporte0; saídas separadas em build-root/output e build-api/output,3 arquivos cada e bundles JS distintos. VITE_API_CONTEXT explícito vazio ou /api, proxy target somente http://127.0.0.1:8080. [Exits e manifestos conferidos](../../target/feature010-evidence/20261102-T017-C1-76b74ad1/verified-stage-manifests-and-exits.json).

Regressão F0 não repetida:19 fontes/contratos/configurações/testes/lock/runner pertinentes comparados com T011 e idênticos. F0 importa exact/types/http/config/vite config; App e os novos componentes/adaptadores US1 não são suas dependências. U154/154 e I86/86 de T011 são evidência histórica reutilizada por aplicabilidade, sem contagem de execução nova. Proxies raiz/API dev/preview anteriores permanecem aplicáveis às fontes de transporte/configuração inalteradas. Typecheck/build históricos não foram estendidos: os atuais foram executados. Fundamentação em c0-applicability.json; nenhuma suíte completa ou Java/Maven foi invocada.

Todos os corpos e hooks antes interrompidos em T014 foram agora concluídos/aprovados com testes de hashes idênticos: US1.1–8, precisão/DTO/URI/filtro/totais/404/falha, gerações e A após B com consumo efetivo, legados, loading/imagem/teclado/status/foco/back/forward e preservação do estado/zero escrita. Não há contador nativo por asserção: comprovação por identidade, teste inalterado sem skip e resultado aprovado, incluindo hooks. Isso não demonstra armazenamento futuro, backend Java/H2, login/compra reais, prova manual de leitor/zoom/clipboard, dispositivo físico ou Feature010 completa. R/J/M permanecem nos gates próprios.

Incidente inicial de instrumentação: consulta a WSL Ubuntu retornou-1/WSL_E_DISTRO_NOT_FOUND, antes de qualquer teste; corrigido somente o nome para Ubuntu-24.04. Avisos systemd de sessão do usuário ocorreram com comandos concluídos e transportes0; sem reparo do SO. Builds avisaram sobre configLoader native futuro/import sem extensão e outDir externo exclusivo; npm0, sem motivo para editar configuração. Nenhuma seleção final falhou por preparação, compilação, descoberta, instrumentação, oráculo ou comportamento. Sem correção funcional ou revalidação adicional necessária.

Playwright encerrou seus próprios filhos Vite/browser; postflight sem processos pertinentes ativos ou listeners8080/5173, sem encerrar processos alheios. Exit numérico do serviço Vite gerenciado não é exposto pelo relatório Playwright e permanece indisponível, distinto dos exits0 da ferramenta/runner; não foi inventado.482 fontes recebidos idênticos durante a prova e1394 arquivos de evidência anterior preservados, incluindo T014/Git-NUL/incidentes. Alterados somente tasks.md, este apêndice e execution.md. Main/HEAD/seleção010, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Git final2 modificados,30 não rastreados,nada staged. Sem stage, commit, push ou PR.

## T018 — autoria U/I da US2 em 2026-11-02

**T018 concluída somente como autoria.** Criados [U/us2-cart.test.ts](../../frontend/tests/unit/us2-cart.test.ts) e [I/us2-cart.test.ts](../../frontend/tests/integration/us2-cart.test.ts), conforme [US2.1–9](spec.md#user-story-2---montar-e-revisar-o-carrinho-público-priority-p1), [matriz U/I](contracts/validation-matrix.md#cenários-individuais), [modelo](data-model.md#cart) e [consumo](contracts/api-consumption.md#codec-e-capacidades). [Contratos, inventário e limites completos](execution.md#t018--autoria-ui-da-us2-em-2026-11-02). Somente T018 marcada; **49 abertas, T019–T067**, nenhuma iniciada.

Base recebida confirmada: raiz %USERPROFILE%/dscommerce-speckit, branch010-jornada-consumidora, HEAD `f23f77a0bad9b0489d45363c360d99bc5d3de298`, seleção010 e Git limpo. C1 conferido: pai `365fbe3cbfb7222057b6a71738a023829ee1d285`, mensagem `feat: add consumer catalog and product details (C1)`, exatamente32 caminhos (29 frontend +3 documentos), sem divergência. Main permanece `6b90e6f44ae2d0f407e7f6efd484a485c560922d`. Checklist16/16 somente lido; pré-requisitos da skill retornaram FEATURE_DIR010 e documentos esperados, ferramenta PowerShell0, sem runner.

Inventário **textual estático**, sem importar/carregar arquivos/configuração: **65 posições U** e **34 casos-base I ×2 contextos =68 posições previstas** (34 raiz e34/api). Não são testes descobertos/executados/aprovados, nem meta para descoberta posterior. U tem21 casos simples +19 entradas inválidas em2 comandos +2 operações de soma acima da capacidade +4 preços legados. I tem16 casos simples +4 preços legados +14 respostas inutilizáveis, por contexto. Os títulos incluem cenário e IDs neutros; parâmetros de comando/contexto distinguem as identidades previstas.

| Camada / famílias | Oráculos escritos |
| --- | --- |
| U E01/P01–P03 | Vazio/total0/inelegível; campos das linhas, 10.00×2+7.50×3=42.50, decimal/expoente e montante acima de2^53 exatos |
| U A01/A02/C05 | Mesmo ID2+1 vira linha única3; IDs Long adjacentes e nomes iguais não colidem;51 linhas não herdam o teto de página50 |
| U Q01/Q02/R01–R03 | Edição/incremento/decremento isolados, mínimo1 sem remover, remoção explícita da linha/última linha |
| U V01–V20/C01–C04/P04/P05 | Texto completo inválido rejeitado na adição/edição; máximo2147483647 aceito, soma/incremento acima rejeitado; overflow monetário sem reduzir quantidade/omitir linhas |
| U O01–O03/L01–L04 | MISSING/INVALID_PRICE/READ_FAILED separados; preço observado e quantidades preservados, resultado ausente não produz total parcial; recuperação por remoção explícita |
| I I01/I02 | Consolidação e soma rejeitada integradas à prévia com uma leitura por ID único, Long textual exato, sem escrita HTTP |
| I I03–I06/L01–L04/I09/I10 | Atualizar nome/preço sem alterar revisão da composição,404 utilizável, preço inválido distinto de falha e overflow de subtotal/total; recuperação por remoção/leitura deliberada |
| I N01–N14/I07/I08/G01–G06 | Falha de rede/corpo/HTML/JSON/schema/ID/envelope404/500/redirect/content-type; prévia STALE/REFRESHING e0 POST; repetição só deliberada; resultados antigos/invalidados não autorizam outra geração/composição/cartId |

Os headers dos arquivos definem protocolos locais futuros: T021 `createCart`/`commandCart`; T022 `projectPreview`/`createPreview`. Não há arquivo de produção, declaração substituta, mock desses módulos ou implementação que devolva resultados para satisfazer o oráculo. `eligible` é calculabilidade/elegibilidade das linhas e `ready` é atualização da prévia; nenhum dos dois estabelece autenticação/autorização ou executa confirmação. Preços legados são vetores controlados de leitura, sem exigir escrita/retorno desses dados pelo Java.

I usa os adaptadores reais recebidos de C1 (`exact`/`http`/`products`), FetchPort com corpos literais e promises adiadas; as fixtures não calculam preço/quantidade nem impõem ordem de leitura entre IDs distintos. Guardas exigem só GET público, destino/path/contexto corretos, sem query/Bearer/Cookie/corpo/Idempotency-Key, sem JSON numérico nativo,0 POST e0 escrita em storage. Storage é apenas guarda ambiente, sem envelope/hidratação T028. U proíbe rede. Entradas anteriores são congeladas; asserções com valores monetários esperados usam literais BigInt, nunca o resultado de outro algoritmo de carrinho. Comparações de diagnósticos usam booleanos em memória antes de qualquer diff; sem credenciais ou captura sensível.

**Pendências de preparação, sem RED:** cart.ts/preview.ts ainda não existem (T021/T022). T020 deverá registrar honestamente eventual bloqueio de import/compilação antes de interpretar asserções; não se criou provider provisório nem se alterou aquele critério. Autoria B é exclusivamente T019; diagnóstico F2 é T020 e validação C2 é T024. A indicação visual, teclado, caminho para catálogo e preservação do campo rejeitado ficam nos testes B; não se atribui prova de UI a U/I. Não foram iniciados T019–T067.

C1/T017 reutilizado como base recebida: U/F1 9 aprovados; I/F1 52 por contexto; B/F1 36 por navegador/contexto; typecheck/builds aprovados na revisão registrada. F0 havia sido reutilizado em T017 por dependências idênticas. Nenhum desses resultados foi repetido ou estendido aos testes F2 novos. Controlled não comprova backend Java real, persistência de pedidos ou prova manual. Históricos reprovados/impedimentos T007/T014 e incidentes dos auxiliares permanecem separados.

Incidente de revisão registrado em execution.md: consulta final PowerShell recusada pelo parser antes de executar, ferramenta1; corrigida somente a expressão da consulta, ferramenta0. Não houve execução dos testes ou alteração do oráculo nessa correção.

Verificação atual somente documental/estática: leitura, correspondência das células U/I/IDs/valores, diff/arquivos novos, imports/links e whitespace. `git diff --check`:0; arquivos novos revisados separadamente. Sem descoberta, Vitest, providers, parser/importação dinâmica, typecheck, build, browsers, Maven, instalação, inventário de processos/portas ou arquivamento de evidências. Ferramenta/runner de testes não iniciados, sem exit atual a atribuir; ausência não virou0. Nenhum processo de serviço iniciado/encerrado. .specify/extensions.yml ausente, sem hooks executáveis. Git final3 modificados,2 novos não rastreados,nada staged. Lockfile, fontes/testes anteriores, Git/NUL, evidências, main/HEAD/seleção010, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Sem stage, commit, push ou PR.

## T019 — autoria B da US2 em 2026-11-02

**T019 concluída somente como autoria.** Criado [browser-controlled/us2-cart.spec.ts](../../frontend/tests/browser-controlled/us2-cart.spec.ts), conforme [US2.1–9](spec.md#user-story-2---montar-e-revisar-o-carrinho-público-priority-p1), [matriz](contracts/validation-matrix.md#cenários-individuais) e [comportamento](contracts/consumer-behavior.md#navegação-e-apresentação). [Registro completo, rastreabilidade e limites](execution.md#t019--autoria-b-da-us2-em-2026-11-02). Somente T019 marcada nesta tarefa; **48 abertas, T020–T067**, nenhuma iniciada.

Estado recebido conferido: raiz %USERPROFILE%/dscommerce-speckit, branch010-jornada-consumidora, HEAD `f23f77a0bad9b0489d45363c360d99bc5d3de298`, main `6b90e6f44ae2d0f407e7f6efd484a485c560922d`, seleção010;3 documentos modificados,2 testes T018 não rastreados,nada staged;18 marcadas/49 abertas. Consultas Git0 e pré-requisitos PowerShell0, sem runner; FEATURE_DIR010 absoluto e documentos esperados. Checklist16/16 somente lido; .specify/extensions.yml ausente antes/depois, sem hooks executáveis.

Inventário **textual estático**, sem carregar/importar teste ou configuração: **38 casos-base =20 individuais B01–B20 +6 entradas Q01–Q06 +4 preços L01–L04 +6 respostas N01–N06 +2 viewports V01/V02**. Configuração recebida prevê controlled-chromium/controlled-firefox/controlled-webkit: **114 posições por contexto**. Raiz e/api são duas invocações futuras separadas,228 posições previstas ao considerar ambas; não há loop de contexto no arquivo. Não são testes descobertos/executados/aprovados nem meta substituta da descoberta posterior.

| Cenário | Casos/oráculos B escritos |
| --- | --- |
| US2.1 | B01: vazio anunciado,total0, caminho catálogo e confirmação desabilitada; B08 também termina vazio após remoção explícita |
| US2.2 | B02: identificação/nome/preço/quantidade/subtotal por linha,10.00×2+7.50×3=42.50, sem encargos; V01/V02: controles/valores em320/1280 CSS px |
| US2.3 | B03: mesma linha2+1 vira3, outra intacta; B04: IDs Long adjacentes e nomes iguais não colidem; B05: inclusão por detalhe Long fora da página |
| US2.4 | B06/B07: edição/incremento/decremento de uma linha e totais literais; B20: teclado, labels e foco |
| US2.5 | B08/B09: mínimo1 não remove, remover explícito retira só linha escolhida/última; B20: remoção via teclado |
| US2.6 | Q01–Q06:0,-1,1.5,texto,2147483648,vazio; campo retorna quantidade2 anterior, erro perceptível/associado e valores20.00/22.50/42.50 preservados; B10: correção válida limpa indicação inválida |
| US2.7 | B11:2147483647×0.01=21474836.47; B12/B13: incremento/adição acima rejeitados sem truncar/duplicar; B14: aviso de subtotal não representável preserva quantidade máxima; B15: total não representável preserva dois subtotais válidos |
| US2.8 | B16:404 utilizável sinaliza linha, remoção explícita recupera restante; L01–L04:zero/negativo/fração de centavo/fora da compra legíveis e inelegíveis sem subtotal inventado; B17: leitura deliberada de preço corrigido preserva quantidades |
| US2.9 | N01–N06:rede/HTML/JSON/500/404 path externo errado/schema sem preço são falha de prévia, não inexistência/preço0; B18: loading anunciado e confirmação bloqueada; B19: nova leitura após ação explícita, sem escrita HTTP |

Carrinho é montado/editado pelas ações da aplicação real. Fixtures somente devolvem HTTP literal e imagem sintética; não fornecem documento/componentes da UI, estado interno de carrinho ou envelope de sessão. HTML é usado somente como corpo de erro da API no controle negativo N02. Não há algoritmo alternativo de composição/quantidade/preço. IDs são textuais exatos no teste e tokens numéricos exatos nos corpos; valores esperados são literais independentes, com alternativas apenas de apresentação decimal/agrupamento. A configuração Playwright recebida permanece intacta, retries0 e capturas sensíveis desligadas.

Os locators definem contrato semântico local para a UI futura, sem impor classe/layout: artigos ou linhas de tabela com Remover, editor Quantidade, ações de incremento/decremento, valores rotulados de prévia e ação de atualização. O editor recebe buffer textual integral e aceita blur/Enter; rejeição restaura o valor aceito com erro associado. Se um controle nativo/locator não puder entregar o vetor, diagnosticar instrumentação/preparação, sem converter a falha da ferramenta em RED funcional, alterar entrada/oráculo ou simular regra no teste. Limites em1/máximo admitem controle já desabilitado ou rejeição anunciada, sempre preservando quantidade/linha. Essas escolhas técnicas não alteram domínio/capacidades ou regras comerciais.

Guardas comuns contam0 POST e0 métodos de escrita, recusam chamadas inesperadas e conferem GET público/IDs/contexto/headers sem credencial/Idempotency-Key. Duplicatas idempotentes de GET por montagem são permitidas com a mesma resposta conhecida. B19 observa duas passagens de frame antes da ação de repetição; não é prova de ausência de timers por tempo ilimitado. Não há login, registro de pedido ou validação de storage nesta autoria. Viewport/foco/semântica automatizados futuros não certificam leitor/contraste/zoom/dispositivo físico.

T018 preservada byte a byte, hashes de fonte conferidos antes/depois: U65 posições e I34 por contexto/68 previstas continuam somente inventários estáticos. cart.ts/preview.ts e Cart/integradores continuam futuros; não criados providers/shims/marcadores. T020 permanece responsável por descoberta/diagnóstico e classificação de bloqueios de preparação, T021–T023 pela implementação, T024 por C2. Não se antecipou nenhuma dessas etapas.

C1/T017 recebido reutilizado sem repetir U/F1 9, I/F1 52/contexto, B/F1 36/projeto/contexto, typecheck/builds ou preparação; F0 já havia sido reutilizado por dependências idênticas. Fontes/configuração/dependências/lock/runner anteriores não mudaram. Aprovação C1 não se estende ao novo arquivo B nem aos imports F2, e controlled não comprova Java real. Históricos reprovados/impedimentos T007/T014, incidentes de auxiliares inclusive T018 e evidências ignoradas preservados.

Revisão atual somente textual: arquivo novo integral, correspondência de cenários/IDs/valores, inventário estático, diff, links/referências e whitespace. `git diff --check`:0; novo arquivo conferido separadamente sem whitespace final/NUL real. Sem descoberta/list, providers, Playwright/browser/webServer, Vitest, runner de evidência, parser/importação dinâmica, typecheck/build, Maven, instalação, processos/portas ou arquivamento. Ferramentas de teste/runner não iniciados, sem exit atual a atribuir; ausência não virou0. Nenhum processo de serviço iniciado/encerrado. Somente3 documentos e1 teste B alterados por T019; Git final3 documentos modificados,3 testes não rastreados,nada staged,19 marcadas/48 abertas. Main/HEAD/seleção010, lockfile, implementação/testes anteriores, Git/NUL, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Sem stage, commit, push ou PR.

## T020 — retomada e diagnóstico F2 bloqueado em 2026-11-02

**T020 aberta/BLOQUEADA por preparação, sem RED funcional ou aprovação C2.** Estado recebido confirmado: raiz %USERPROFILE%/dscommerce-speckit, branch010-jornada-consumidora, HEAD/C1 `f23f77a0bad9b0489d45363c360d99bc5d3de298`, main `6b90e6f44ae2d0f407e7f6efd484a485c560922d`, seleção010;3 documentos modificados,3 testes não rastreados,nada staged.19 marcadas/48 abertas, T020–T067. [Registro completo de recuperação, comandos, exits e asserções pendentes](execution.md#t020--retomada-e-diagnóstico-f2-bloqueado-em-2026-11-02).

Antes de executar, encontrados artefatos parciais concluídos em [20261102T150408-T020-F2-3ddebdd7](../../target/feature010-evidence/20261102T150408-T020-F2-3ddebdd7/). Processos Windows/Linux e listeners Linux conferidos, sem runner pertinente ativo ou8080/5173; nenhum processo encerrado.486 fontes/seleção e1.671 arquivos históricos coincidem em tamanho/hash. Tentativas e retornos indisponíveis anteriores preservados. **Nenhuma seleção U/I/B ou listagem foi repetida.**

| Seleção recuperada | Previsão estática | Observado | Exit ferramenta / runner / pai / WSL |
| --- | --- | --- | --- |
| U |65 posições |Coleta falhou por import cart;0 casos executados |1 /70 /70 /0 |
| I raiz/API |34/contexto,68 posições |Coleta falhou por import cart;0 casos executados |1 /70 /70 /0 |
| B raiz |38-base,114 posições |114 listadas,38/projeto;0 executadas |list0 /não invocado /não invocado /0 |
| B /api |38-base,114 posições |114 listadas,38/projeto;0 executadas |list0 /não invocado /não invocado /0 |

Vitest list --no-static-parse não produziu discovery.json U/I; sem inventário efetivo ou resultado funcional dessas posições. Manifestos U/I válidos para os arquivos de diagnóstico existentes não aprovam runner70. Playwright --list gerou JSON com contexto correto, zero erros e zero resultados de execução; reconciliação nominal B sem ausentes/extras/duplicatas.228 identidades listadas nos dois contextos não são228 testes executados. Exits de execução não iniciada/serviços permanecem indisponíveis, sem fabricar0.

cart.ts/T021, preview.ts/T022 e Cart.tsx/integração App-Catalog-ProductDetails/T023 continuam ausentes/pendentes. Cart é a primeira causa comprovada da coleta; preview é ausência estática adicional. Não se executou browser para produzir falha de locator sobre UI inexistente, nem se criaram substitutos. Todos os corpos/helpers/hooks F2 ficaram sem asserções funcionais alcançadas: comandos/aritmética/observações, transporte/gerações, UI/teclado/labels/quantidade preservada e guardas0 POST/escritas. [Inventário de autoria](../../target/feature010-evidence/20261102T150408-T020-F2-3ddebdd7/static-authorship-inventory.json), [reconciliação B](../../target/feature010-evidence/20261102T150408-T020-F2-3ddebdd7/browser-nominal-reconciliation.json) e [locais de asserção pendentes](../../target/feature010-evidence/20261102T150408-T020-F2-3ddebdd7/unreached-assertion-sites.json), sem contador nativo por asserção.

Nesta retomada somente inspeções/pré-requisitos/reconciliação documental: helper recebido review-f2.sh executou Node0/transporte0, sem testes; pré-requisitos PowerShell0/FEATURE_DIR010 e checklist16/16. Consulta inicial Linux com quoting incorreto retornou127, command-not-found/ajuda java; nenhum teste/build Java, exits individuais indisponíveis. Consulta corrigida por script: ps0/ss0/WSL0. Observação precoce anterior ferramenta1/exits então indisponíveis e avisos systemd preservados, sem confusão com os resultados recuperados. Detalhes e verificações finais em resume-20261102T1905/; hooks ausentes.

Critério T020 e todos os oráculos preservados; ajuste específico T007/T014 não estendido. Faltam coleta U/I e execução funcional F2 aplicável; T020 permanece aberta. T021–T067 não iniciadas. Sem repetição C1/F0, typecheck/build, instalação, Maven, browser/proxy ou R/J/M. Sem stage/commit/push/PR; C1/lockfile/históricos/main/HEAD/seleção010/D009-01/IV005 preservados.

## Ajuste autorizado do critério T020 em 2026-11-02

**T020 concluída somente como diagnóstico documental; F2/C2 sem aprovação.** [Critérios anterior/revisado e decisão completa](execution.md#ajuste-autorizado-do-critério-t020-em-2026-11-02). O critério anterior exigia descobrir/executar F2 antes das regras/UI, embora os imports cart/preview e Cart/integração pertencessem a T021–T023. O critério revisado admite exclusivamente os impedimentos comprovados por esses artefatos futuros, exigindo causas/exits/seleções, separação entre inventário estático/listagem/execução e identificação das asserções não alcançadas para T024. Mantidos os procedimentos gerais e todos os critérios funcionais.

Reutilizados somente os resultados já registrados: U/I com coleta interrompida no import cart, Vitest1/runner-pai70/transporte0;65 U/68 I somente previsões estáticas. B raiz e `/api`:114 identidades listadas por contexto,38/projeto, list0, nenhuma execução. Nenhuma asserção funcional F2 alcançada. A checkbox documental não aprova runner, RED/GREEN ou C2; tentativas, exits/retornos indisponíveis e relatos originais permanecem históricos. Não houve nova descoberta, execução, reconciliação ou arquivamento.

**Prova futura obrigatória em T024, após T021–T023:** descobrir/reconciliar U/I efetivamente com identidades/parametrizações/console/relatórios/exits; executar integralmente os três arquivos F2, sem filtro de título, U e I (raiz/API) e B em raiz/API nos projetos controlled-chromium/controlled-firefox/controlled-webkit; exercitar e aprovar todas as asserções antes não alcançadas, inclusive helpers/hooks, guardas e estados acessíveis. As previsões U/I e a listagem B não substituem essas provas. Permanecem as demais verificações/regressões previstas, inclusive F1 quando a integração alterar suas fontes/dependências, com reutilização somente se aplicável. R fica para T058. Nenhum procedimento futuro foi executado nesta decisão.

Somente T020 marcada;20 marcadas/47 abertas, T021–T067 não iniciadas. Estado Git mantém3 documentos modificados,3 testes não rastreados,nada staged. Raiz/branch/HEAD/C1/main/seleção010, lockfile, fontes/testes/evidências, D009-01 e IV005 preservados. Sem stage, commit, push ou PR.

## T021 — composição e aritmética do carrinho em 2026-11-02

**T021 concluída somente como implementação com revisão estática; sem GREEN F2/C2.** Criado [cart.ts](../../frontend/src/domain/cart.ts): createCart/commandCart, linhas únicas por ID textual exato, soma/quantidade validadas integralmente, edição/incremento/decremento, mínimo1 sem remoção implícita e remoção própria. Rejeição conserva a referência/revisão/composição anterior; mudanças produzem snapshots congelados, preservando owner e dados conhecidos. Sem novo teto de linhas/estoque/quantidades. [Registro completo de decisões, verificações e limites](execution.md#t021--composição-e-aritmética-do-carrinho-em-2026-11-02).

calculateCartAmounts fornece somente aritmética sobre preços conhecidos, reutilizando multiplyCents/sumCents da fundação exata: centavos BigInt, um subtotal por linha, null se indisponível/overflow, total completo ou null e vazio0. Não altera quantidade/composição para tornar valor representável, não acrescenta encargos nem implementa estados/observações/atualização da prévia. projectPreview/createPreview ficam em T022; Cart/componentes/integração ficam em T023; vínculo/autenticação continuam posteriores.

Raiz/branch/HEAD/C1/main/seleção010 e estado recebido confirmados:3 documentos modificados,3 testes não rastreados,nada staged;20 marcadas/47 abertas. Pré-requisitos PowerShell0/FEATURE_DIR010, checklist16/16 somente lido, hooks ausentes e ignores recebidos suficientes. Nenhuma instalação, descoberta/list, teste/runner, typecheck/build, browser/proxy ou Maven executado. T021 não exige execução própria; revisão estática não é GREEN nem fornece exit de teste/runner. Ambiente preparado preservado.

Históricos T020 mantidos: U/I coleta interrompida no import cart, Vitest1/runner-pai70/transporte0; B apenas listado114/contexto,38/projeto, list0, nenhuma execução.65 U/68 I somente estáticas, nenhuma asserção funcional alcançada naquela prova. cart.ts agora implementado não altera esses fatos nem comprova preparação atual; preview/UI pendentes. T024 mantém descoberta/reconciliação U/I e execução integral F2/contextos/projetos, todas as asserções antes interrompidas e regressões existentes. Sem repetição de provas/evidências anteriores ou extensão da aprovação C1 ao novo código.

Somente T021 marcada;21 marcadas/46 abertas T022–T067, não iniciadas. Fontes/testes anteriores, lockfile, Git/NUL, históricos, main/HEAD/seleção010, D009-01 e IV005 preservados. Sem stage, commit, push ou PR.

## T022 — observações e atualização da prévia em 2026-11-02

**T022 concluída somente como implementação com revisão estática, sem GREEN F2/C2.** Criado [preview.ts](../../frontend/src/domain/preview.ts), com projectPreview/createPreview do protocolo T018. [Implementação, decisões, revisão e limites](execution.md#t022--observações-e-atualização-da-prévia-em-2026-11-02). Dados observados ficam separados da composição; cartId/revision/owner/itens/quantidades não são alterados pelas leituras.

AVAILABLE/MISSING/INVALID_PRICE/READ_FAILED distintos, sem omitir itens sinalizados ou transformar falha em produto removido/preço0. Reutilizados ProductsClient.detail e a aritmética exata de cart.ts/fundação; léxico inválido preservado, subtotal indisponível/total incompleto ou overflow como null, sem encargos/limites novos. Leitura por ID único, geração própria com readGeneration, snapshots congelados e publicação somente do ticket válido; dados/erros tardios não substituem leitura nova. Snapshot não inicia rede/retry. Estados UNCHECKED/REFRESHING/CURRENT/STALE/BLOCKED separados; ready false quando desatualizada, inválida ou vazia. Estimativa/dados anteriores retidos são apenas apresentação; eligible é calculabilidade, não prontidão. Backend continua autoridade do preço no registro, sem congelamento pela prévia.

Estado recebido confirmado: raiz/branch/HEAD/C1/main/seleção010 esperados,3 documentos modificados,4 não rastreados,nada staged;21 marcadas/46 abertas. Pré-requisitos PowerShell0/FEATURE_DIR010; checklist16/16 somente lido; hooks ausentes e ignores recebidos mantidos. cart.ts, fundação/adaptadores/readGeneration, testes/lockfile/seleção conferidos por hash e preservados. Nenhum ajuste de T021, UI T023 ou checkout antecipado.

Somente revisão estática/imports/referências/whitespace; sem descoberta, teste/runner, typecheck/build, instalações, browser/proxy ou Maven. Ambiente preparado reutilizado; T022 não exige execução própria. Históricos/evidências/retornos indisponíveis T020 preservados: U/I coleta interrompida,1/70/70/0; B114/contexto apenas listado, list0, nenhuma execução;65 U/68 I só estáticas. Módulos agora existentes não comprovam coleta/compilação/asserções. T024 mantém todas as provas integrais F2/contextos/projetos, asserções antes interrompidas e regressões. Nenhuma evidência repetida/reconciliada/arquivada.

Somente T022 marcada;22 marcadas/45 abertas T023–T067, não iniciadas. C1, lockfile, Git/NUL, históricos, main/HEAD/seleção010, D009-01 e IV005 preservados. Sem stage, commit, push ou PR.

## T023 — UI e integração do carrinho em 2026-11-02

**T023 concluída somente como implementação com revisão estática; sem GREEN F2/C2.** Criado [Cart.tsx](../../frontend/src/ui/Cart.tsx) e conectados App/Catalog/ProductDetails. [Decisões, verificações e limites](execution.md#t023--ui-e-integração-do-carrinho-em-2026-11-02). App conserva o carrinho em memória entre rotas e centraliza comandos sobre o último estado aceito; catálogo/detalhe só enviam a intenção de adicionar o produto exibido. cart.ts/preview.ts recebidos não foram alterados.

UI com linhas por ID, nome, preço/quantidade/subtotal/total exatos, vazio/caminho ao catálogo, erros associados e ações distintas de incremento/decremento/remoção. Editor textual entrega o buffer integral por blur/Enter, restaura a quantidade aceita após rejeição e limpa indicação após correção. Atualizar prévia é explícito; snapshots/tickets do domínio evitam prontidão obsoleta. Itens indisponíveis/preços inválidos/falhas/overflow permanecem sinalizados; texto indisponível substitui valor não calculável, sem preço0/soma parcial inventados. Preços podem mudar até o registro.

Carrinho é volátil nesta etapa, com limite de recarga informado; sem sessionStorage/hidratação/login/checkout. Checking/blocked explícitos continuam impedindo apresentação/edição/refresh, sem reset de dados; placeholders das outras histórias mantidos. Confirmar pedido permanece desabilitado, sem POST. Layout/labels/teclado/foco implementados, sem certificação ou prova de navegador/manual por leitura.

Estado inicial conferido: raiz/branch/HEAD/C1/main/seleção010 esperados,3 documentos modificados,5 não rastreados,nada staged;22 marcadas/45 abertas. Pré-requisitos PowerShell0, checklist16/16 somente lido, hooks ausentes e ignores recebidos mantidos.16 fontes/testes/lock/seleção protegidos por comparação de hashes; nenhuma instalação ou alteração em cart/preview. Somente revisão estática, sem testes, descoberta/list, typecheck/build, browser/proxy, Maven, runner, reconciliação ou arquivamento. Retornos/limites históricos T020 e aprovação histórica C1 preservados, sem extensão à implementação nova.

T024 mantém descoberta/reconciliação efetiva U/I, execução integral F2/contextos/projetos e aprovação de todas as asserções antes interrompidas/guardas e regressões. App/Catalog/ProductDetails alterados tornam pertinente a regressão F1 na validação, com reutilização somente se fundamentada por dependências. Somente T023 marcada;23 marcadas/44 abertas T024–T067 não iniciadas. C1, lockfile, Git/NUL, main/HEAD/seleção010, D009-01 e IV005 preservados. Sem stage, commit, push ou PR.


## T024 — validação C2 em 2026-11-02

**Somente T024 concluída, C2 aprovado em ambiente controlled.** T001–T024 marcadas/43 abertas T025–T067, não iniciadas. Estado recebido confirmado: raiz/branch/HEAD/C1/main/seleção010 esperados, seis modificados/seis não rastreados/nada staged. [Comandos, causas, limites e decisão completos](execution.md#t024--validação-c2-em-2026-11-02). Evidência exclusiva [20261102-T024-C2-13b7b522](../../target/feature010-evidence/20261102-T024-C2-13b7b522/), com inspeção prévia de processos/portas/resultados, seleções sequenciais e ambiente preparado reutilizado, sem instalação.

| Seleção executada aceita | Resultado efetivo | Descoberta / ferramenta / runner / pai / WSL |
| --- | --- | --- |
| F2 U |65/65 |0 /0 /0 /0 /0 |
| F2 I raiz + /api |34+34=68/68 |0 /0 /0 /0 /0 |
| F2 B raiz-r2 |38 por projeto;114/114 |0 /0 /0 /0 /0 |
| F2 B /api |38 por projeto;114/114 |0 /0 /0 /0 /0 |
| Regressão F1 B raiz |36 por projeto;108/108 |0 /0 /0 /0 /0 |
| Regressão F1 B /api |36 por projeto;108/108 |0 /0 /0 /0 /0 |

Projetos controlled-chromium/controlled-firefox/controlled-webkit, todos em cada contexto B;228 identidades F2 B executadas nos dois contextos. Descoberta U/I real com Vitest list --no-static-parse, execução run; B --list e execução separadas, arquivos completos sem filtros de título/estágio/retry. [Inventário nominal, console e relatórios](../../target/feature010-evidence/20261102-T024-C2-13b7b522/nominal-reconciliation.json): zero ausentes/extras/duplicatas/skipped/interrompidos nas seleções aceitas, parametrizações e metadata de contexto conferidas. Não se contam listagens ou previsões como execução.

Tentativa inicial f2-browser-root preservada:114 executados,87 aprovados/27 falhos (29/9 por projeto), Playwright1/runner70/pai70/WSL70; descoberta0. Ambiguidade de getByLabel(/Quantidade/i) entre textbox e alerta Quantidade inválida interrompeu B08, Q01–Q06, B10 e B12 por projeto. Regra de quantidade não foi demonstrada defeituosa.27 error-context.md automáticos foram rejeitados pelo runner; manifesto daquela tentativa permanece inválido, anexos locais não aprovados e sem publicação. [Diagnóstico](../../target/feature010-evidence/20261102-T024-C2-13b7b522/initial-failure-diagnostic.json). Corrigido somente título do alerta Cart.tsx para Não foi possível alterar o item, preservando corpo/label/associação/comandos/testes/oráculos. B inteiro revalidado na raiz e executado em /api após a correção, sem relaxar runner ou expectativas.

npm run typecheck e builds npm run build -- --outDir exclusivo, raiz/API: execuções iniciais preservadas e repetidas na revisão corrigida. typecheck-r2/build-root-r2/build-api-r2: npm0/runner0/pai0/WSL0; artefatos/contextos/hashes conferidos em [tool-checks.json](../../target/feature010-evidence/20261102-T024-C2-13b7b522/tool-checks.json). Logs conservam avisos não fatais Vite/WSL e observações antecipadas sem exit ainda disponível, sem convertê-las em resultados de teste. Exits nativos capturados imediatamente antes de arquivar, distintos dos runners/transportes; exits individuais dos serviços geridos pelo Playwright indisponíveis, sem inventar0. Pós-voo sem runners/serviços pertinentes restantes; nenhum processo alheio encerrado.

Asserções funcionais F2 antes bloqueadas/interrompidas aprovadas pelos corpos completos e helpers/hooks: comandos/exatidão, gerações/leituras/ausência de escrita, erro associado/restauração, disponibilidade/recuperação e estados acessíveis/foco. [Resolução dos locais históricos](../../target/feature010-evidence/20261102-T024-C2-13b7b522/t020-assertions-resolution.json), sem contador nativo de asserções/linhas/ramos. B08/B12 usam caminho habilitado; alternativas desabilitadas e fallback condicional tabTo não são alegados como executados; B20 comprova foco explicitamente. O diagnóstico T020 e seus exits/limites permanecem históricos: sua checkbox documental não aprovou F2/C2.

F1 B foi reexecutado integralmente porque App/Catalog/ProductDetails mudaram. Reutilizados somente F1 U9/I104 e F0 U154/I86/proxy de T017/T011, por independência e identidades pertinentes iguais (18 dependências F1 U/I,19 F0), ambiente/contextos compatíveis e [manifestos/relatórios verificados](../../target/feature010-evidence/20261102-T024-C2-13b7b522/reused-report-verification.json), conforme [fundamento de aplicabilidade](../../target/feature010-evidence/20261102-T024-C2-13b7b522/regression-applicability.json). São provas históricas aplicáveis, não novas execuções. Sem suíte completa/Maven/Java/R/M; controlled não comprova backend real. Sem persistência/login/confirmação antecipados.

Cart.tsx e três documentos alterados nesta tarefa; fontes recebidas restantes/testes/lockfile/históricos preservados. [Revisão de diff/novos arquivos/links/whitespace](../../target/feature010-evidence/20261102-T024-C2-13b7b522/final-review.json), git diff --check0 nativo Windows; Git final seis modificados/seis não rastreados/nada staged. Preservados C1, main/HEAD/seleção010, Git/NUL, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito. Sem stage, commit, push ou PR.

Revisões suplementares preservadas: inicial Node1/Git Linux diff --check2 por CRLF recebido; v2 Node1 por divergência de status no Git Linux após consulta Windows, sem concluir hashes/links. Diagnóstico Linux2 separado e Git nativo Windows0 registrados; revisão documental v3 usa o status Windows, conserva o diagnóstico Linux e confere identidades recebidas/prefixos/links/whitespace novo. Sem normalizar arquivos, alterar configuração Git ou repetir testes; resultados funcionais permanecem separados desses incidentes de revisão. Erro auxiliar de quoting em Get-Item não virou prova; stdout vazio foi conferido depois por leitura binária.


## T027 — diagnóstico F3 bloqueado por acesso ao WSL em 2026-11-05

**T027 aberta/BLOQUEADA, nenhum teste iniciado e nenhum RED funcional/C3.** [Registro integral da tarefa, aceite, comandos/exits, causas, inventário e revisores](execution.md#t027--diagnóstico-f3-bloqueado-por-acesso-ao-wsl-em-2026-11-05). Checkpoint confirmado: raiz `%USERPROFILE%/dscommerce-speckit`, branch `010-jornada-consumidora`, HEAD/T026 `8dc170f258a5951edea344985c006c58590940ee`, Git inicialmente limpo/sem staged e seleção010. Commit T026: pai/T025 `0718b52533a29e1213f75f9cc2906ab61d991b87`, somente novo teste B US3 e checkbox T026; T025 contém U/I e sua própria marcação. T025/T026 marcadas, T027 aberta;26 marcadas/41 abertas, sem alterar tarefas seguintes.

Evidência local exclusiva [20261105T130916-T027-F3-5c486a34](../../target/feature010-evidence/20261105T130916-T027-F3-5c486a34/), preservando22 pastas históricas. Skill speckit-implement e procedimento review-agent lidos; revisores reais `/root/t027_conformidade` (escopo/matriz/inventário) e `/root/t027_qa` (comandos/evidências/classificação/aceite) somente leitura, sem edição ou execução de testes. Ambos conferiram a previsão e apoiaram manter o bloqueio; pareceres e revisões finais registrados no execution e em reviewers.json local.

| Seleção exclusivamente `@focus` | Previsão de autoria | Descoberta efetiva | Execução/resultado atual |
| --- | --- | --- | --- |
| U `tests/unit/us3-session.test.ts` |65 |Indisponível |0 iniciados, sem resultado |
| I `tests/integration/us3-session.test.ts`, raiz |13 |Indisponível |0 iniciados, sem resultado |
| I mesmo arquivo, `/api` |13;26 nos dois contextos |Indisponível |0 iniciados, sem resultado |
| B `tests/browser-controlled/us3-session.spec.ts`, raiz |8/projeto;24 |Indisponível |0 iniciados, sem resultado |
| B mesmo arquivo, `/api` |8/projeto;24 |Indisponível |0 iniciados, sem resultado |

Cada contexto B prevê8 controlled-chromium,8 controlled-firefox e8 controlled-webkit,48 posições nos dois contextos. [Inventário estático por ID/grupo/parâmetro](../../target/feature010-evidence/20261105T130916-T027-F3-5c486a34/static-inventory.json): U C01–06,V01×41,V02×8,V03×3,S01×6,S02; I H01/H02/W01/W02,F01×2,F02×4,F03×2,F04 por contexto; B B01–06,B07×malformed/future-version. Não há relatório funcional, descoberta nominal ou reconciliação console/JSON nesta rodada.

**Adiados explicitamente `@joint6`, sem selecionar/executar:** U A01×3,A02×14,A03/A04,A05×3,A06 (23); I R01×3,R02–04,P01–03,P04×access/quota/write,P05×CONFIRMED/REJECTED,P06 (15/contexto,30); B B08,B09×PREPARED/IN_FLIGHT,B10/B11,B12×hold/success,B13–16 (11/projeto/contexto,33/contexto,66 nos dois). Tentativas/confirmar entre abas, US3.4–6 e parte de US3.7 continuam C6/CR; limites de duplicate/restore/crash/fechamento físico e prova M permanecem futuros. Controlled não comprova backend Java real.

Preflight real: `wsl.exe --list --verbose` retornou **-1**, `Wsl/EnumerateDistros/Service/E_ACCESSDENIED`; chamada direta `wsl.exe -d Ubuntu-24.04 -- bash <evidência-linux>/preflight-linux.sh` retornou **-1**, `Wsl/Service/E_ACCESSDENIED`, antes de iniciar o script guest. Exits nativos capturados imediatamente e separados em arquivos; processo PowerShell de inspeção **0** não aprova WSL ou testes. Linux ps/ss/Node/OS, ferramentas/browsers atuais, descoberta, execução, runner e pai do runner têm exits **indisponíveis**, pois não iniciados. Versões Ubuntu/T004/T024 são históricas, não confirmação atual. Logs WSL originais preservados, derivados readable identificados só para leitura.

Processos Windows Node/node_repl/wslservice observados, sem encerramento; Get-NetTCPConnection negado, sem exit nativo. Fallback de inspeção `netstat.exe -ano -p tcp` **0**, sem listener Windows8080/5173 no filtro; nada conclui sobre guest Linux. Nenhuma saída frontend/test-results/playwright-report/blob-report encontrada. Sem servidor/browser/runner da tarefa iniciado ou encerrado. Não houve instalação/elevação/reparo/fallback Windows, typecheck/build, Maven, joint6 ou suíte integral.

[Comandos planejados, não executados](../../target/feature010-evidence/20261105T130916-T027-F3-5c486a34/planned-commands.json): U/I Vitest `list --no-static-parse` e `run`, arquivos US3 exatos, projeto respectivo e `--testNamePattern @focus`; B listagem e execução separadas, arquivo exato, `--grep @focus`, três projetos controlled, raiz/API em invocações sequenciais com VITE_API_CONTEXT=CONSUMER_API_CONTEXT, base loopback5173 e relatórios/output exclusivos pelo runner recebido. Placeholders desse arquivo são procedimento futuro, não comandos invocados ou evidência de sucesso.

Classificação observada: **infraestrutura/acesso WSL anterior à preparação e descoberta**; nenhuma asserção de corpo/helper/hook U/I/B alcançada. Compilação, descoberta, instrumentação de teste, oráculo e comportamento não foram avaliados; não há falha funcional ou guardas aprovados. Imports envelope/storage/hydrate ausentes e App volátil são pendências estáticas T028/T029, sem falha de coleta observada nesta sessão. Em eventual B, distinguir entry/seed, B03 após recarga e política condicional B05 pelo ponto real observado. Não criar substitutos nem presumir resultados para fechar diagnóstico.

Pré-requisitos por leitura equivalente autorizada: script comum pode persistir seleção via Save-FeatureJson; não invocado, exit indisponível, FEATURE_DIR/documentos/overrides conferidos. Checklist16/16 somente lido, hooks ausentes antes/depois e ignores recebidos mantidos. Incidente auxiliar de snapshot PowerShell5/metadados preservado localmente, sem publicação; novo received-sources-lean.json com492 hashes antes das edições. Leituras de arquivos de portas ainda ausentes e lentidão de consultas não são falhas de teste; detalhes/exits no execution. Aplicação/testes/lockfile/seleção e históricos preservados.

**Aceite não satisfeito:** faltam ambiente acessível, descoberta/execução/reconciliação focal por camada/contexto/projeto e RED funcional ou regra já correta comprovada; inventário de autoria não substitui essas provas. T027 mantida aberta; ajustes T007/T014/T020 não estendidos, T028+ não iniciadas. Somente execution.md e quickstart.md são candidatos ao futuro commit documental; tasks.md intacto, target ignorado. Sem stage/commit/push/PR/operações destrutivas. D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito preservados. Revisão final executada: git diff --check0;492 identidades,490 intactas e prefixos dos dois documentos preservados; links/novos trechos/whitespace e marcadores sensíveis conferidos. Dois pareceres finais No findings., consolidados em reviewers.json. Estado Git final: somente execution.md/quickstart.md modificados, nenhum novo versionável, nada staged; HEAD/branch/main/seleção preservados. Relatórios de revisão em final-review.json/final-*.log/.exit locais, sem equivaler a teste funcional.


## T027 — retomada do diagnóstico F3 em 2026-11-05

**T027 continua aberta: U/I bloqueados na coleta; RED funcional somente parcial em B03, sem C3.** [Registro completo, comandos, classificação e aceite](execution.md#t027--retomada-do-diagnóstico-f3-em-2026-11-05). Nova evidência exclusiva [20261105T143600-T027-F3-6807ba2a](../../target/feature010-evidence/20261105T143600-T027-F3-6807ba2a/), preservando a tentativa anterior de E_ACCESSDENIED e seus dois acréscimos documentais.

Checkpoint esperado conferido: branch010-jornada-consumidora, HEAD/T0268dc170f258a5951edea344985c006c58590940ee, seleção010, somente execution.md/quickstart.md já modificados e nada staged. T025/T026 marcadas;26 marcadas/41 abertas; nenhuma task marcada nesta rodada. Skill speckit-implement e procedimento review-agent efetivamente lidos; revisores reais somente leitura /root/t027_matriz_retomada e /root/t027_qa_retomada acionados para matriz e QA. [Leituras, acionamentos e pareceres](../../target/feature010-evidence/20261105T143600-T027-F3-6807ba2a/reviewers.json).

Preflight atual: wsl list0, Ubuntu-24.04/WSL2 inicialmente Stopped; wsl true0 **com aviso systemd da sessão usuario-local-wsl**. Linux/preparação/descoberta/B operantes depois; sem reparo. Ubuntu24.04.5, Node24.22.1/npm11.19.1, dependências fixadas presentes, portas8080/5173 livres e processos/saídas conferidos. Inspeção ldd inicial70 era instrumentação sem path privado do WebKit; leitura do wrapper e nova inspeção r2 com seu caminho de bibliotecas retornaram0/missing[] nos três browsers. Originais preservados, sem instalação. ldd não é launch; B executado demonstra os browsers operantes. Pré-requisitos por leitura equivalente para não persistir seleção; checklist16/16/hooks ausentes/ignores mantidos.

Quatro planos executáveis novos baseados em T024 e schema do runner, sem reutilizar planned-commands.json antigo. Chamados por run-all.ps1/run-stage.sh via evidence.sh, etapas exclusivas, filtros @focus em descoberta **e** execução; I parametrizado root/api no próprio arquivo. B raiz/API sequenciais, três projetos controlled, contextos/env iguais e relatórios/output exclusivos.

| Seleção @focus | Previsão | Descoberta efetiva | Execução observada | Descoberta / execução / runner / pai / WSL |
| --- | --- | --- | --- | --- |
| U us3-session.test.ts |65 |Bloqueada |Não iniciada;0 casos |1 /indisponível /70 /70 /70 |
| I us3-session.test.ts |13 raiz+13/api |Bloqueada |Não iniciada;0 casos |1 /indisponível /70 /70 /70 |
| B us3-session.spec.ts raiz |24;8/projeto |24;8/projeto |3 aprovados/21 falhos |0 /1 /70 /70 /70 |
| B mesmo arquivo /api |24;8/projeto |24;8/projeto |3 aprovados/21 falhos |0 /1 /70 /70 /70 |

U/I: ERR_MODULE_NOT_FOUND em session/envelope linhas24/28, gate E010_DISCOVERY_FAILED respeitado; sem run, inventário nominal ou asserções U/I. storage/hydrate são ausências estáticas adicionais, sem erro independente observado.65/26 permanecem previsões; codec/validação/escrita/hidratação/falhas/guardas não aprovados. Falha de coleta não é RED funcional.

B: [reconciliação suplementar local](../../target/feature010-evidence/20261105T143600-T027-F3-6807ba2a/nominal-reconciliation.json) confere IDs/títulos/contextos/parâmetros B01–06/B07 malformed/future-version:8 por controlled-chromium/firefox/webkit,24/contexto,48 executados,6 aprovados/42 falhos, sem ausentes/extras/duplicatas/skipped/interrompidos/retry. Em cada contexto,18 falham em entry129 (0 envelopes), antes dos oráculos principais. B03×3 falha na retenção da quantidade4 após reload396, com carrinho vazio: RED funcional parcial; verificações posteriores de isolamento/linhas/sessionIds não alcançadas. B05×3 aprova somente política condicional de links, sem provar abertura/isolamento. Hooks concluídos sem erro adicional; guardas de higiene/POST/login/segurança observados sem contador de asserções/ramos.

Playwright1 distinto de runner70:21 anexos error-context.md/contexto gerados automaticamente foram rejeitados por E010_RETRY_OR_ATTACHMENT/E010_ARCHIVE_BLOCKED. JSON/console/anexos preservados locais, sem manifesto/reconciliação B aprovada ou publicação; suplementação diagnóstica não flexibiliza o runner. Exits nativos de descoberta/execução, runner, pai e WSL separados e capturados imediatamente. Exit0 do host que conclui o loop não aprova os quatro transportes70; exits individuais de Vite/browsers indisponíveis.

**Adiamento explícito @joint6, não selecionado/executado:** U A01×3,A02×14,A03/A04,A05×3,A06 (23); I R01×3,R02–04,P01–03,P04×access/quota/write,P05×CONFIRMED/REJECTED,P06 (15/contexto,30); B B08,B09×PREPARED/IN_FLIGHT,B10/B11,B12×hold/success,B13–16 (11/projeto/contexto,33/contexto,66 nos dois). C6/CR e M mantêm envio/login/preflight reais e limites de restore/duplicação/crash/fechamento físico. Controlled não comprova backend Java real.

Pós-voo ps/ss/WSL0, sem processos/serviços pertinentes ou listeners8080/5173 restantes; nenhum encerramento manual/alheio. Sem alterar aplicação/testes/runner/lockfile/seleção ou iniciar T028+, typecheck/build/Maven/suíte integral/R/J/M. Históricos, D009-01 e IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito mantidos.

**Aceite incompleto; T027 aberta.** [Revisão final](../../target/feature010-evidence/20261105T143600-T027-F3-6807ba2a/final-review.json): git diff --check0,492 identidades/490 intactas, prefixos dos dois registros preservados, diff/links/scripts/evidências revisados. Somente execution.md/quickstart.md modificados, sem novos versionáveis/nada staged; branch/HEAD/main preservados. Diff disponível para revisão pela Ponte Direta; sem stage/commit/push/PR.

Consolidação auxiliar: Node Windows26.13.0 retornou1 por SyntaxError do template antes de escrever; tentativa preservada e corrigida em auxiliar exclusivo v2, exit0. Incidente documental separado de Node Linux24.22.1 dos runners/testes; nenhuma execução funcional repetida.

## Ajuste autorizado do aceite T027 em 2026-11-05

A T027 foi concluída como diagnóstico F3 parcial por decisão expressa do usuário. A T028 pode prosseguir. Os estados históricos “aberta” dos dois registros anteriores correspondem às respectivas tentativas.

A [decisão e as evidências](execution.md#ajuste-autorizado-do-aceite-t027-em-2026-11-05) registram o RED funcional do B03, a coleta bloqueada de U/I e o arquivamento reprovado de B. Após T028/T029, T030 exige execução funcional integral F3 `@focus`, reconciliação e arquivamento válido pelo runner para o aceite C3.


## T030 — validação C3 no Ubuntu em 2026-11-06

**T030 aberta; aceite C3 bloqueado por instrumentação.** [Registro completo](execution.md#t030--validação-focal-c3-no-ubuntu-em-2026-11-06), rodada [20261106-T030-C3-d211fb06](../../target/feature010-evidence/20261106-T030-C3-d211fb06/), base6e40c335e2aac285323d136075ab3d54c93418f2, branch010-jornada-consumidora. Preflight direto Ubuntu24.04.5, sem wsl.exe; Node24.22.1/npm11.19.1, npm ci0/lockfile preservado, portas livres. Seleção ignorada e referência main ausentes nesta cópia recuperadas da origem local, sem trocar branch/HEAD.

Resultados focais: U65/65 em diagnóstico separado; I13/13 raiz+13/13/api; B24/24 raiz e24/24/api,8 por projeto controlled. Descobertas65/26/24/24, exits0. Runners oficiais U70 (scanner Bearer/JWT sobre título, execução não iniciada), I1 (JSON contém30 joint6 skipped além dos26 focais); ferramentas U diagnóstico/I0. B ferramentas/runners/pais0, reconciliação e manifestos aprovados sem anexos. Primeiras tentativas de preparação70 preservadas; nenhuma falha comportamental focal observada, sem converter diagnóstico em aceite do runner. [Reconciliação suplementar](../../target/feature010-evidence/20261106-T030-C3-d211fb06/supplementary-reconciliation.json), [relatório](../../target/feature010-evidence/20261106-T030-C3-d211fb06/REPORT.md) e [pacote local de revisão](../../target/feature010-evidence/20261106-T030-C3-d211fb06/evidence-review.tar.gz). Originais U recusados ficam locais fora do pacote; manifesto íntegro de resultado reprovado não aprova C3.

Diagnóstico suplementar T029/Chromium raiz: aviso ITEM_UNAVAILABLE retirado ao esvaziar, ausente após reload e no envelope vazio, quatro checks true/POST0/tool0. Primeira tentativa1 inconclusiva por interceptador do diagnóstico atingindo módulo Vite; v2 corrige somente essa rota local. Sem alteração de aplicação/teste/runner/config/lockfile. Revisores somente leitura /root/t030_matriz e /root/t030_evidencias, leituras e pareceres preservados. @joint6 adiados U23/I15 por contexto/B11 por projeto/contexto; M e C6/CR continuam pendentes. Não executados Maven/J/R/M/typecheck/build; B04/B05 conservam seus limites. Checklist T030 e commit aguardam revisão; somente execution.md/quickstart.md alterados.


## T030 — C3 oficial após patch no Ubuntu em 2026-11-06

**Nova rodada oficial aprovada; T030 permanece aberta para revisão.** [20261106-T030-C3-patch-b4d1b679](../../target/feature010-evidence/20261106-T030-C3-patch-b4d1b679/), [relatório](../../target/feature010-evidence/20261106-T030-C3-patch-b4d1b679/REPORT.md), [registro detalhado](execution.md#t030--c3-oficial-após-patch-no-ubuntu-em-2026-11-06). HEAD6e40c335 com patch sem commit; git apply --check0/apply0, testes do reconciliador26/26/tool0. U65/65 e I26/26, descoberta focal/completa65/88 e26/56,23/30 joint6 skipped excluídos nominalmente pelo novo suporte F3, JSONs nativos preservados. B24/24 raiz e24/24/api,8 por projeto controlled. Descobertas/execuções/runners/pais0; quatro manifestos íntegros29/29/25/25 arquivos, sem anexos/retry B. [Pacote para revisão](../../target/feature010-evidence/20261106-T030-C3-patch-b4d1b679/evidence-review.tar.gz).

Preflight Ubuntu direto sem wsl.exe, pós-voo sem5173/8080/processos pertinentes. Rodada anterior e prefixos de execution/quickstart preservados; bloqueios anteriores não reescritos. @joint6 U23/I15 por contexto/B11 por projeto/contexto, M/C6/CR e limites B04/B05 continuam pendentes. Sem repetir Maven/J/R/M/typecheck/build/T029 suplementar. Revisores reais somente leitura, pareceres e Git final no relatório. T030 não marcada, sem stage/commit/push.


## T033 — diagnóstico focal US4 retomado em 2026-11-06

**T033 aberta para revisão, sem aceite C4 ou RED funcional principal comprovado.** Rodada [20261106T085010-T033-F4-049d514e](../../target/feature010-evidence/20261106T085010-T033-F4-049d514e/), [relatório](../../target/feature010-evidence/20261106T085010-T033-F4-049d514e/REPORT.md), [registro completo](execution.md#t033--diagnóstico-focal-us4-retomado-em-2026-11-06), [consolidação suplementar](../../target/feature010-evidence/20261106T085010-T033-F4-049d514e/diagnostic-summary.json). Base43771c09d076ca6a36182c9d451a83b7d41e7436, branch010-jornada-consumidora, checkpoint limpo, T031/T032 marcadas. Seleção exclusiva dos três arquivos us4-identity @focus; I raiz+/api internos, B nos três projetos controlled em raiz e /api. Preflight Ubuntu24.04.5/WSL2, Node24.22.1/npm11.19.1, dependências/launchs0, portas livres; Git CRLF ajustado somente no ambiente dos processos.

Retomada reutilizou coletas U/I bloqueadas (manifestos13+13 íntegros) e174 resultados nativos B raiz v2, sem transformá-los em aceite. Runner raiz observado encerrado; inspeção de atividade0/portas livres antes de iniciar **somente B /api v2 pendente**. Nenhuma etapa concluída/interrompida repetida. Tentativa inicial B raiz de argumentos inválidos preservada com manifesto13 íntegro, sem execução; plano v2 corrige ordem do arquivo antes dos projetos, sem editar testes/runner.

U previsto233 e I128/contexto não são inventários descobertos: coletas0 válidas, ferramenta descoberta1, execução não iniciada, runner/pai/Bash/WSL70; imports passwordEntry e api/login ausentes. B raiz e /api:174 coletados/174 resultados por contexto,58 por projeto,171 failed/3 timedOut (57/1 por projeto), descoberta0/execução1/runner-pai-Bash-WSL70. Reconciliação nominal suplementar sem ausentes/extras/duplicatas/skipped/retries; não substitui arquivo oficial. Preparação B:171 falhas no campo Senha esperado,2 timeouts de confirmação desabilitada e1 timeout sem prova de alcance da asserção principal por contexto. Não provam mistura de titulares ou rejeição de entrada. Limpeza secundária separada:117 contadores+3 relógio por contexto; raiz1 diagnóstico Firefox+1 timeout secundário de click400 (Chromium), /api2 timeouts secundários de click400 (Chromium/Firefox);122 casos com múltiplos erros em cada contexto.

B v2:174 anexos error-context.md/contexto, E010_SECRET/E010_ARCHIVE_BLOCKED, sem manifesto oficial. Guarda genérica encontra342 atribuições com identificadores de código nos snippets/contexto; sem correspondência dos valores conhecidos na busca em memória. Não flexibilizar guarda nem aprovar anexos/originais locais. Consolidação auxiliar0 não aprova runner70; nenhum pacote rejeitado foi promovido. Credenciais preservadas, sem valores ou digests individuais neste registro.

LF B16/V14 por Chromium/Firefox/WebKit, raiz e /api: os seis falharam antes da inserção/watchLF, anotações de fronteira ausentes, validação não alcançada. Não comprovadas chegada de LF, remoção nativa ou rejeição da aplicação. Transformação antes da validação jamais contará como rejeição da aplicação. B06 permanece sintético e parou antes do dispatch; clipboard nativo/Java/R/M pendentes. @cp5/@joint6, C5/C6/CR/CJ/M e limites D009-01/IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. C4/T038 deverá alcançar as provas bloqueadas após implementação.

Pós-voo0: zero runners/CLIs pertinentes, portas5173/8080 livres; exits individuais de serviços/browsers indisponíveis. Incidentes auxiliares corrigidos estão no relatório, sem novas execuções de teste. Preservação de fontes/prefixos em source-preservation.json e revisão Git/whitespace em final-review-v2.json. Apenas execution.md/quickstart.md alterados; T033/T034 abertas, testes/produção/tasks/runner preservados. Sem stage/commit/push ou Maven/typecheck/build/R/J/M.

Revisão de fechamento: 499 identidades de fonte conferidas,497 intactas; somente os dois registros documentais mudaram e seus prefixos históricos estão byte a byte preservados. git diff --check exit0; stage vazio e T031/T032 marcadas, T033/T034 abertas. A primeira revisão auxiliar (final-review.json/exit70) exigia newline final até em JSON e sinalizou somente preflight-summary.json e resume-inspection.json: ambos válidos, sem whitespace final, preservados como estavam. A revisão v2 registra essas duas ausências de newline como observações de formato JSON, sem alterar originais nem repetir testes; exige newline nos scripts/Markdown e ausência de whitespace final em todos os arquivos de autoria conferidos. Resultado completo em final-review-v2.json; esse aceite é documental/Git, não aceite funcional ou de arquivamento.

[Revisão final v2](../../target/feature010-evidence/20261106T085010-T033-F4-049d514e/final-review-v2.json).


## T033 — captura B corrigida em 2026-11-06

**Arquivamento oficial corrigido; casos continuam reprovados e T033 aberta para revisão.** Rodada [20261106T175712-T033-archive-fdaa7117](../../target/feature010-evidence/20261106T175712-T033-archive-fdaa7117/), [relatório completo](../../target/feature010-evidence/20261106T175712-T033-archive-fdaa7117/REPORT.md), [registro](execution.md#t033--correção-exclusiva-do-arquivamento-b-em-2026-11-06). Branch010-jornada-consumidora/HEAD43771c09d076ca6a36182c9d451a83b7d41e7436. Originais20261106T085010-T033-F4-049d514e e prefixos documentais preservados; U/I reaproveitados com coleta bloqueada nos imports previstos, sem reexecução.

Nova configuração optativa playwright.evidence.config.ts herda a original, usando reporter separado/preserveOutput:never. Emissão conserva IDs/títulos/projetos/status/retry/locais/diagnóstico/anotações sem quadros de código e sem anexos automáticos error-context.md publicados; quantidades omitidas explícitas, temporários descartados pelo Playwright só nas pastas novas. Anexos inesperados permanecem bloqueáveis. Scanner/parser e testes US4/produção/configuração original/package/lock intactos. Testes do reporter2/2 e controle focal de arquivamento de falha do harness1/1, ferramentas/WSL0. Controle REAL B02:3/3,{"failed":2,"timedOut":1}, descoberta0/execução1/runner1/pai-WSL1, manifesto25 íntegro; separado dos348 casos completos.

Seleções oficiais integrais sequenciais B raiz e /api, mesmo arquivo/@focus/três projetos,174 coletados/executados por contexto,58/projeto. Raiz{"timedOut":3,"failed":171}; /api{"timedOut":3,"failed":171}; descoberta0/execução1/runner-pais-WSL1 em ambos. Manifestos oficiais25/25 arquivos, divergências0; scanner aceito,0 ausentes/extras/duplicatas/retries/skipped/interrupted,0 anexos publicados/arquivos error-context.md remanescentes, omissões automáticas registradas174/174. Captura/reconciliação oficiais completas sem E010_SECRET/E010_ARCHIVE_BLOCKED; runner1/reconciliação não aprovada preservam falhas, sem GREEN ou aprovação C4.

Preparação de senha/confirmar/timeouts e erros secundários de limpeza discriminados no relatório. LF B16 mantém status/anotações por Chromium/Firefox/WebKit e raiz/api: ausência de fronteira observada não prova remoção/entrega/rejeição; transformação anterior à validação jamais conta como rejeição da aplicação. B06 é sintético; clipboard nativo/Java, C4/T038 e @cp5/@joint6/C5/C6/CR/CJ/M continuam separados. D009-01/IV005 — EXCEÇÃO DOCUMENTADA, sem PASS estrito — preservados. Pós-voo/identidades/prefixos/whitespace/Git em final-review.json. Somente infraestrutura de emissão e dois registros documentais alterados; T033/T034 abertas, sem stage/commit/push ou novas execuções U/I/Maven/typecheck/build/R/J/M.

## T041 — diagnóstico F5 antes da implementação em 2026-11-12

**BLOQUEADO/parcial; T041 aberta para revisão, sem RED funcional ou aceite C5.** Rodada [20261112-T041-F5-83b291a4](../../target/feature010-evidence/20261112-T041-F5-83b291a4/), [relatório com comandos/exits/causas por caso](../../target/feature010-evidence/20261112-T041-F5-83b291a4/REPORT.md), [registro](execution.md#t041--diagnóstico-parcial-f5-bloqueado-em-2026-11-12). Branch010-jornada-consumidora/HEADfeac69d1dd99a8d55207e49d067990f11a939356; checkpoint limpo, T039/T040 marcadas. F5 somente nos três arquivos us5-checkout, sem filtro; U unit, I integration raiz+/api internos; B três projetos controlled por contexto. Runner oficial existente em pastas novas, sem alterar testes/produção ou iniciar T042.

U94 previstos/0 coletados/0 iniciados, descoberta1/runner70 por import attempt ausente. I48+48 previstos/0 coletados/0 iniciados, uma descoberta1/runner70 por checkout ausente. B raiz105 previstos/coletados (35/projeto),5 iniciados somente no Chromium:4 timedOut+1 interrupted;100 não iniciados, execução130/runner70 após SIGINT restrito ao CLI próprio por preparação indisponível. Não contar results=[] como execução/skipped. B /api105 previstos/coletados (35/projeto),0 iniciados: descoberta nativa0, adaptador de preparação78, runner70;78 não é falha nativa de coleta. Asserções principais US5 não demonstradas; botões/componentes ausentes e timeout não são RED.

Nativo raiz preservado; parser oficial recusa interrupção/casos sem resultado, E010_RETRY_OR_INTERRUPTION. Manifestos13/13/20/14 conferidos no [fechamento](../../target/feature010-evidence/20261112-T041-F5-83b291a4/final-review.json), sem falha observada de escrita/scanner, sem transformar integridade em aprovação funcional. Inventários/hashes de autoria, dois contextos e todos os títulos/projetos constam de diagnostic-summary-v2.json. Pós-voo0, portas livres, dependências conforme pins; evidências anteriores e prefixos preservados. Sem repetição, C5/F6/Java/R/J/M, stage, commit ou push; T041 continua aberta e os bloqueios funcionais permanecem para revisão antes das tarefas futuras.

## T041 — parecer sobre o fechamento com a rodada existente

[Revisão documental](../../target/feature010-evidence/20261112-T041-F5-83b291a4/REVIEW-T041.md), sem repetir testes/runner: **T041 permanece aberta pelo critério atual**, que exige preparação válida e causas funcionais por caso ou aprovação preexistente. Imports necessários pertencem a T042/T043/T045; a ação autenticada está desabilitada até a implementação de coordenação/UI T042/T044. O recorte comprovado antes dela foi coleta B e precondições, não um caso funcional F5 independente concluído. Reconfirmados os registros de105 identidades por contexto,5 corpos B raiz, interrupção130, gate78 após coleta /api0 e recusa do parser; manifestos13/13/20/14 e hashes dos testes conferidos por leitura, sem divergências.

Preservação/reconciliação são exigidas pelo protocolo; GREEN/runner0 não são exigência geral para documentar um diagnóstico reprovado/bloqueado. A falta aqui é de entrega funcional conforme T041, não de tornar o runner verde. A menor ação para avançar sem antecipar T042 é uma decisão explícita sobre ajuste específico do critério para admitir os impedimentos existentes e reservar provas integrais a T046/C5; não aplicada nesta revisão. Critérios/tarefas, código/testes, REPORT e evidências anteriores preservados. Verificação/Git atuais em review-verification.json; o final-review.json original continua histórico. Sem novas execuções, stage, commit ou push.
