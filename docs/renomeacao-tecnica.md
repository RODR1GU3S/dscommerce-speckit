# Renomeação técnica do E-commerce — SDD

A revisão parte de `701349fe0908ca0643a0b7ca2477c2558481ce37`, na branch `chore/e-commerce-sdd-branding`. O escopo inclui a identidade do projeto, o empacotamento e as referências usadas para executar e verificar a aplicação. Os critérios de aceitação preservam rotas, contratos funcionais, regras de negócio e esquema de dados. As suítes existentes cobrem as regressões, inclusive os fluxos com sessão anterior e resultado de pedido incerto.

| Referência | Antes | Depois |
| --- | --- | --- |
| Pacote Java | `com.devsuperior.dscommerce` | `com.rodr1gu3s.ecommerce` |
| Árvore de fontes e testes | `com/devsuperior/dscommerce` | `com/rodr1gu3s/ecommerce` |
| Classe de entrada do Spring Boot | `DscommerceApplication` | `EcommerceApplication` |
| Coordenadas do backend | `com.devsuperior:dscommerce` | `com.rodr1gu3s:e-commerce-sdd` |
| Nome e descrição Maven | `dscommerce` · `DSCommerce backend service` | `E-commerce — SDD` · `E-commerce — SDD backend service` |
| Aplicação Spring | `dscommerce` | `e-commerce-sdd` |
| H2 em memória | `dscommerce`, `dscommerce-test` | `e-commerce-sdd`, `e-commerce-sdd-test` |
| Pacote npm | `dscommerce-consumer` | `e-commerce-sdd-frontend` |
| Marca no navegador e na interface | `DSCommerce` | `E-commerce — SDD` |

A chave `dscommerce.tab-session` continua sendo lida e gravada com o mesmo nome para recuperar sessões e pedidos incertos em abas existentes. Os créditos ao DevSuperior, os títulos do material de origem, URLs de execuções anteriores, hashes e comandos registrados nas evidências mantêm a grafia original. Os seletores antigos nessas evidências correspondem à revisão que gerou os relatórios. Para novas execuções, o seletor Maven e a classe Java usada pelo Playwright são `com.rodr1gu3s.ecommerce.config.ConsumerJourneySupportTest`.

## Inventário de referências

A busca sem distinção entre maiúsculas e minúsculas por `dscommerce` e `devsuperior` encontrou referências em 398 arquivos versionados da revisão base e em 37 arquivos da árvore revisada, incluindo este mapa. Nas árvores de produção, testes, frontend e CI, restaram quatro ocorrências de `dscommerce.tab-session` em três arquivos. As demais referências são documentais, incluindo créditos, trechos históricos e links de execuções anteriores.

## Reprodução

O [guia do Harness](harness.md) descreve o uso de Java 21 e Maven Wrapper. Use uma compilação limpa na worktree de renomeação para evitar que classes Java do pacote anterior permaneçam em `target`. No frontend, siga os [procedimentos da Feature 010](../specs/010-jornada-consumidora/quickstart.md), com Node 24.22.1, npm 11.19.1 e os três navegadores Playwright nos contextos raiz e `/api`. Os critérios de descoberta, reconciliação e aprovação permanecem os mesmos.

## Configurações locais para atualizar depois

| Ambiente | Referências a revisar |
| --- | --- |
| IntelliJ IDEA | Reimportar `pom.xml` para atualizar o módulo Maven. Em `.idea`, revisar o módulo legado `dscommerce-speckit.iml` e configurações de execução, testes e cobertura com a classe principal, pacotes, diretório de trabalho ou módulo antigo. |
| Codex CLI | Revisar `%USERPROFILE%/.codex/config.toml`, projetos confiáveis por caminho, diretório inicial de atalhos e automações locais que apontem para o checkout anterior. O ponteiro opcional `.specify/feature.json` refere-se à feature selecionada. |
| MCP | Revisar o `cwd`, o caminho do repositório e o comando de inicialização do bridge DSCommerce em sua configuração local. Atualizar o nome do servidor e seus consumidores em conjunto se o identificador também for renomeado. Manter o vínculo com o repositório remoto atual até haver uma mudança remota autorizada. |
