# Preparação do ambiente QA — anexos por evento

## Estado desta etapa

Este documento prepara a implantação isolada, mas **não declara o ambiente QA provisionado**.

Na revisão do repositório:
- Há roteiro integrado e migration específica para anexos múltiplos de patrocínio.
- O projeto não contém `wrangler.toml` nem `cloudflare/wrangler.toml` no caminho esperado; portanto, não há configuração versionada suficiente para publicar um Worker QA com segurança por linha de comando.
- O workflow anterior executava apenas o arquivo de teste de isolamento. Foi ajustado para executar `npm test`, verificar sintaxe do Worker, Apps Script e painel administrativo, e disparar também quando arquivos de `js/`, `tests/` ou `package.json` mudarem.
- Não foram encontrados neste fluxo acesso operacional ao Cloudflare, Google Apps Script ou Google Drive para criar recursos. Nenhum recurso remoto foi criado ou alterado.

## Configuração existente identificada

A configuração versionada `wrangler.jsonc` é compartilhada com o Worker chamado `adm`. Não deve ser usada diretamente para publicar QA, pois seu nome e suas configurações atuais não isolam o ambiente. O Worker usa `env.DB` (binding D1) e também referencia os bindings `AI` e `CHECKLIST_FILES`. Variáveis/secrets referenciados incluem `GAS_WEBAPP_URL`, `GAS_UPLOAD_SECRET`, `TURNSTILE_SECRET_KEY`, `INFINITEPAY_API_KEY`, `INFINITEPAY_HANDLE`, `MTB_PAYMENT_URL`, `TRAIL_PAYMENT_URL` e `WORKER_PUBLIC_URL`. Não copiar valores de produção.

O Apps Script define a raiz do Drive por uma constante `DRIVE_ROOT_FOLDER_ID` no código e valida ações internas com a propriedade `CLOUDFLARE_UPLOAD_SECRET`. O projeto GAS de QA deve usar uma raiz de Drive própria e um segredo diferente.

**Atenção à origem CORS:** `ALLOWED_ORIGINS` está atualmente codificado no Worker com os endereços de produção do portal e painel. Um painel QA não será aceito até que a lista seja configurada para incluir exclusivamente as origens QA no código/implantação de QA. Não adicionar a origem QA ao Worker de produção.

## Recursos que devem ser criados manualmente em QA

Use nomes inequivocamente separados de produção:

| Recurso | Nome sugerido | Regra |
|---|---|---|
| Cloudflare Worker | `itaitinga-mtb-api-qa` | Não reutilizar o Worker oficial |
| D1 | `itaitinga-mtb-qa` | Banco vazio e exclusivo |
| Google Apps Script | Projeto `Itaitinga MTB — QA` | Implantação Web App separada |
| Google Drive | Pasta raiz `ITMR-QA-ANEXOS` | Conta/pasta exclusiva, sem arquivos reais |
| Eventos | `QA_MTB_2026`, `QA_TRAIL_2026` | Registros sintéticos |
| Painel | URL de preview/QA separada | Nunca apontar para API de produção |

## Segredos e configurações

Configurar somente nos ambientes de QA, nunca no Git:
- Worker QA: `GAS_WEBAPP_URL` apontando ao Web App QA; `GAS_UPLOAD_SECRET` com segredo exclusivo de QA.
- Apps Script QA: propriedade `CLOUDFLARE_UPLOAD_SECRET` com o mesmo segredo exclusivo.
- Apps Script QA: ID da pasta raiz exclusiva de QA em `DRIVE_ROOT_FOLDER_ID`.
- D1 QA: executar a migration de anexos múltiplos somente depois de criar as tabelas-base e inserir eventos/fixtures de QA.
- Worker QA: configurar binding D1 apontando exclusivamente ao D1 QA e demais variáveis exigidas pelo Worker, usando valores sintéticos.

Não copiar tokens, cookies, IDs de pastas reais ou segredos de produção. Não colocar segredos em arquivos de configuração versionados.

## Resultado da automação na branch

O workflow `.github/workflows/attachments-audit.yml` foi ampliado para validar também `js/main-v62.js` e executar `npm test`. A execução GitHub Actions associada ao commit `884479a58b16576c4a164e5b634fbfe9c0e55e2a` terminou com sucesso: todas as sete etapas do job `validate` foram concluídas, incluindo sintaxe do Worker, Apps Script, painel e suíte completa. Isso confirma testes automatizados no CI, não testes integrados de serviços.

## Bloqueios antes de provisionar

1. Identificar e documentar a configuração completa de bindings/variáveis do Worker atual, sem copiar valores secretos.
2. Criar D1 vazio e confirmar que o schema-base corresponde à versão esperada pela branch.
3. Criar Apps Script QA e pasta Drive QA; verificar que a conta de execução tem acesso somente à pasta QA.
4. Confirmar que nenhum endpoint, URL ou segredo de QA aponta para produção.
5. Criar dois eventos e usuários administrativos sintéticos com permissões distintas.
6. Só então aplicar a migration em D1 QA e executar o roteiro integrado.

## Critérios de isolamento obrigatórios

- O Worker QA não pode aceitar credenciais/sessões de produção.
- O GAS QA não pode receber chamadas do Worker de produção e vice-versa.
- A pasta Drive QA não pode ser a pasta raiz usada pelos eventos reais.
- O D1 QA não pode ser o banco configurado no Worker oficial.
- Não usar CPF, documentos, comprovantes ou dados pessoais reais nos fixtures.
- Não fazer testes destrutivos contra produção.
- Manter arquivos de teste no Drive QA até a conferência final; não criar rotina automática de limpeza/exclusão.

## Execução automatizada

Na branch, o workflow `.github/workflows/attachments-audit.yml` agora deve:
1. Validar sintaxe do Worker.
2. Validar sintaxe de `backend/Codigo.gs` e `backend/Despesas.gs`.
3. Validar sintaxe de `js/main-v62.js`.
4. Executar a suíte completa com `npm test`.

Esses testes são estáticos/automatizados locais. **Não substituem** os testes integrados com D1, Apps Script e Drive QA.

## Aprovação necessária para a etapa seguinte

Para provisionar os recursos remotos, é necessário que o proprietário crie ou disponibilize os recursos exclusivos de QA e forneça apenas os identificadores não secretos necessários à configuração. Segredos devem ser inseridos diretamente nos painéis de configuração dos respectivos serviços, nunca enviados no chat ou commit.

Até essa etapa:
- Nenhuma migration foi aplicada em qualquer D1 remoto.
- Nenhum deploy de Worker, Pages ou Apps Script foi realizado.
- Nenhum arquivo ou pasta do Drive real foi alterado.
- Nenhum teste integrado foi executado.


## Bloqueio crítico encontrado e corrigido no Apps Script

A constante com ID literal da raiz foi removida de `backend/Codigo.gs`. A raiz agora é lida das Script Properties por `obterRaizDriveConfigurada_()`. A validação é bidirecional: QA só aceita a pasta `ITMR-QA-ANEXOS`, e PRODUÇÃO rejeita essa pasta. O ID real da produção não deve ser copiado para QA nem exposto em commits, logs ou mensagens.

O Worker QA também deve usar um segredo `GAS_UPLOAD_SECRET` novo, definido como secret no Cloudflare QA, e o projeto Apps Script QA deve ter o mesmo valor em `CLOUDFLARE_UPLOAD_SECRET`. Não inserir nenhum desses valores no arquivo `wrangler.qa.example.jsonc`.

## Modelo Wrangler QA

Foi adicionado `wrangler.qa.example.jsonc` como modelo. Ele usa nome de Worker e recursos de QA, mas contém placeholders intencionais para o ID do D1 e URL do Apps Script. **Não está pronto para deploy** enquanto os placeholders não forem substituídos por identificadores QA confirmados. O bucket R2 de checklist também precisa ser criado exclusivamente para QA. Não reutilizar IDs, buckets, URLs ou secrets de produção.

O modelo não configura credenciais de InfinitePay nem Turnstile. Não executar fluxos de pagamento reais no QA; para testes de checkout, usar mock/sandbox apropriado e desabilitar qualquer integração financeira real.


## Separação efetiva da raiz do Google Drive no Apps Script

O código foi alterado para não manter o ID da raiz do Drive no repositório. As funções que acessam a raiz agora usam `obterRaizDriveConfigurada_()`, que exige as propriedades de script abaixo:

| Propriedade | Produção | QA |
|---|---|---|
| `APP_ENV` | `PRODUCAO` | `QA` |
| `DRIVE_ROOT_FOLDER_ID` | ID atual da raiz de produção, recuperado diretamente da configuração atual e cadastrado no projeto GAS de produção | ID exclusivo da pasta `ITMR-QA-ANEXOS` |
| `CLOUDFLARE_UPLOAD_SECRET` | segredo atual de produção | segredo novo e exclusivo de QA |

**Comportamento de segurança:** se `APP_ENV` estiver ausente ou inválido, ou se a raiz não estiver configurada, o Apps Script interrompe o acesso ao Drive. Quando `APP_ENV=QA`, o código também exige que a pasta raiz tenha exatamente o nome `ITMR-QA-ANEXOS`.

### Ordem obrigatória antes de qualquer publicação do Apps Script

1. No projeto Apps Script de produção, cadastrar `APP_ENV=PRODUCAO` e `DRIVE_ROOT_FOLDER_ID` com o valor atual da constante existente na versão publicada. O ID deve ser copiado diretamente da configuração atual para as propriedades do projeto, sem colá-lo em issues, commits ou mensagens.
2. Conferir a presença das propriedades e a permissão do projeto sobre a pasta de produção. Não publicar a nova versão antes dessa conferência.
3. Criar um projeto Apps Script separado para QA e uma pasta raiz independente chamada exatamente `ITMR-QA-ANEXOS`.
4. No projeto QA, cadastrar `APP_ENV=QA`, o ID da pasta QA e um `CLOUDFLARE_UPLOAD_SECRET` novo.
5. Configurar o Worker QA com o mesmo segredo novo em `GAS_UPLOAD_SECRET` e a URL do Web App QA. Não compartilhar propriedades entre projetos.
6. Fazer primeiro os testes de leitura e gravação com dados sintéticos, confirmando que os arquivos aparecem somente sob a raiz QA. Não usar anexos reais.

A alteração está somente na branch de desenvolvimento. Nenhuma propriedade de Script Properties foi criada ou modificada, nenhum ID foi copiado para o QA e nenhuma implantação foi executada. A versão de produção atualmente publicada continua inalterada.


## Pré-validação manual do Apps Script (somente leitura)

Antes de publicar qualquer versão, abra o projeto Apps Script correspondente e execute manualmente a função `validarConfiguracaoDrive_` pelo editor.

A função:
- Lê `APP_ENV` e `DRIVE_ROOT_FOLDER_ID` das Script Properties.
- Tenta abrir a pasta configurada e confirmar seu nome.
- Em QA, aceita somente `ITMR-QA-ANEXOS`.
- Em PRODUÇÃO, rejeita a pasta `ITMR-QA-ANEXOS`.
- Retorna o ambiente e o nome da raiz validada.

A pré-validação não cria, move, exclui ou altera arquivos, pastas ou propriedades. Ela confirma que a configuração e o acesso de leitura à pasta estão disponíveis para a conta que executa o script. Execute-a separadamente no projeto de produção e no projeto QA.

**Atenção:** não execute `configurarSistema()` como substituto dessa validação. Essa função cria/atualiza abas da planilha e não é um teste de configuração do Drive.

Se a função falhar, não publique. Corrija as Script Properties ou as permissões diretamente no projeto correspondente e execute novamente. Não envie IDs ou segredos pelo chat.

A função de listagem de anexos de inscrição também foi ajustada para propagar erros de acesso/configuração do Drive, em vez de retornar uma lista vazia e ocultar a falha.


## Conferência obrigatória das permissões do Google Drive

A função `validarConfiguracaoDrive_` confirma o acesso de leitura e o nome da raiz, mas **não inspeciona as permissões de compartilhamento da pasta nem as permissões herdadas pelos arquivos**. Alguns fluxos também tentam aplicar `DriveApp.Access.PRIVATE`; quando essa tentativa falha, o código registra o erro e segue o fluxo. Portanto, a validação por código não é prova de que todos os anexos estejam privados.

Antes da publicação, revisar manualmente as permissões da raiz de produção e da raiz QA no Google Drive:

- Conferir o campo **Acesso geral** da raiz e das pastas descendentes: não deve estar como “Qualquer pessoa com o link” nem público.
- Revisar usuários, grupos e acesso de domínio com permissão herdada da raiz. Manter somente pessoas e grupos que realmente precisam acessar os documentos daquele ambiente.
- Confirmar que a conta/projeto Apps Script de QA não possui acesso à raiz de produção e que a conta de produção não utiliza a raiz QA.
- Lembrar que arquivos podem herdar permissões da pasta pai; verificar a cadeia de pastas, não apenas a permissão individual do arquivo.
- Não remover permissões em massa nem alterar pastas reais como parte desta auditoria. Qualquer ajuste deve ser deliberado pelo responsável pelo Drive.

A pré-validação atual continua sendo somente leitura e não substitui esta conferência de compartilhamento.


### Política aplicada no upload dos anexos

Os fluxos de upload de inscrições, GPX, despesas, checklist e patrocínios agora passam pela função `garantirArquivoPrivadoDrive_`. Se o Apps Script não conseguir aplicar `DriveApp.Access.PRIVATE`, o fluxo falha, registra o ID do arquivo preservado no log e não prossegue como se a política tivesse sido aplicada.

Essa proteção por arquivo **não elimina permissões herdadas da pasta pai** nem comprova que a raiz não esteja compartilhada. A conferência manual da raiz e da cadeia de pastas acima continua obrigatória. Em caso de falha no upload, não apagar o arquivo automaticamente: usar o ID registrado para conferência administrativa.


## Preparação manual do Apps Script QA — publicação controlada

A publicação do Apps Script é manual e deve ser feita pelo proprietário do projeto. Não há publicação automática pelo GitHub Actions.

1. Criar um projeto Apps Script separado chamado `Itaitinga MTB — QA` (não reutilizar o projeto publicado de produção).
2. Copiar para o projeto QA os arquivos `.gs` atualizados da branch, preservando os arquivos auxiliares necessários ao funcionamento do projeto.
3. Criar a pasta raiz exclusiva do Drive com o nome exato `ITMR-QA-ANEXOS`. Não usar pastas ou arquivos reais.
4. Em **Configurações do projeto → Propriedades do script**, cadastrar `APP_ENV=QA`, `DRIVE_ROOT_FOLDER_ID` com o ID da pasta QA e `CLOUDFLARE_UPLOAD_SECRET` com um segredo exclusivo. O segredo não deve ser enviado pelo chat ou salvo no Git.
5. No editor, selecionar e executar manualmente `validarConfiguracaoDrive_`. O resultado esperado é `valido: true`, ambiente `QA` e nome da raiz `ITMR-QA-ANEXOS`. Se falhar, não publicar.
6. Conferir manualmente as permissões da raiz QA e garantir que ela não compartilha arquivos reais nem herda permissões de pastas de produção.
7. Somente quando o Worker QA e os secrets estiverem prontos, usar **Implantar → Nova implantação → App da Web** no projeto QA. A URL publicada deve ser configurada como `GAS_WEBAPP_URL` no Worker QA. Não alterar a implantação de produção.
8. Se o Worker precisar chamar o Web App sem autenticação Google interativa, a configuração de acesso da implantação deve permitir a chamada externa; manter a proteção da ação interna pelo segredo exclusivo e validar que o projeto publicado é o QA. Não tornar o projeto de produção mais permissivo.
9. Após publicar, copiar apenas a URL do Web App QA para a configuração do Worker QA. Nunca copiar o segredo para o repositório.

**Ponto de parada para o proprietário:** quando o código estiver pronto e os recursos QA criados, vou avisar que chegou a etapa de publicar manualmente o Apps Script e fornecer a sequência exata. Não publicar agora nem atualizar a implantação de produção.
