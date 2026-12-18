# Preparação do ambiente QA — anexos por evento

## Estado desta etapa

Este documento prepara a implantação isolada, mas **não declara o ambiente QA provisionado**.

Na revisão do repositório:
- Há roteiro integrado e migration específica para anexos múltiplos de patrocínio.
- O projeto não contém `wrangler.toml` nem `cloudflare/wrangler.toml` no caminho esperado; portanto, não há configuração versionada suficiente para publicar um Worker QA com segurança por linha de comando.
- O workflow anterior executava apenas o arquivo de teste de isolamento. Foi ajustado para executar `npm test`, verificar sintaxe do Worker, Apps Script e painel administrativo, e disparar também quando arquivos de `js/`, `tests/` ou `package.json` mudarem.
- Não foram encontrados neste fluxo acesso operacional ao Cloudflare, Google Apps Script ou Google Drive para criar recursos. Nenhum recurso remoto foi criado ou alterado.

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
