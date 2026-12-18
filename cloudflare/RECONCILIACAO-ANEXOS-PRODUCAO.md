# Reconciliação de anexos em produção

## Objetivo e segurança

A reconciliação compara os vínculos do D1 com os arquivos ativos encontrados no Google Drive para um único evento. A operação é estritamente somente leitura.

- D1: valida schema e executa consultas SELECT parametrizadas pelo evento.
- Google Apps Script: enumera pastas e arquivos, ignora itens na lixeira e não altera a estrutura.
- Worker: exige sessão administrativa válida e autorização do administrador para o evento.
- Não cria, move, exclui, restaura ou altera compartilhamentos.
- Não corrige vínculos automaticamente.
- Qualquer consulta incompleta, schema incompatível, pasta duplicada ou limite excedido interrompe a reconciliação.

## Ativação controlada

O Worker exige:
- `APP_ENV=PRODUCAO`
- `ATTACHMENT_RECONCILIATION_ENABLED=true`
- Binding `DB` já utilizado pelo Worker de produção.
- `GAS_WEBAPP_URL` apontando para a implantação Web App do Apps Script de produção.
- Secret `GAS_UPLOAD_SECRET` igual à Script Property `CLOUDFLARE_UPLOAD_SECRET` do Apps Script.

As variáveis `APP_ENV` e `ATTACHMENT_RECONCILIATION_ENABLED` devem ser configuradas no painel do Worker Cloudflare, preservando as demais variáveis já existentes. Manter `APP_ENV=PRODUCAO` e `ATTACHMENT_RECONCILIATION_ENABLED=false` até que a nova versão do Apps Script esteja publicada e validada. Não adicionar variáveis incompletas ao `wrangler.jsonc`, para não sobrescrever configurações existentes no painel.

## Preparação manual do Apps Script

A publicação continua manual e deve ser feita pelo proprietário:

1. Atualizar somente o arquivo `backend/Codigo.gs` no projeto Apps Script de produção com a versão revisada desta branch. Não substituir os demais arquivos sem necessidade.
2. Em Configurações do projeto → Propriedades do script, conferir:
   - `APP_ENV=PRODUCAO`
   - `DRIVE_ROOT_FOLDER_ID` com o ID da raiz de Drive que o projeto já utiliza em produção.
   - `CLOUDFLARE_UPLOAD_SECRET` com o mesmo segredo já configurado no Worker, sem compartilhar o valor.
3. No editor, executar `validarConfiguracaoDrive_`. O retorno esperado é `valido: true`, ambiente `PRODUCAO` e nome da raiz correta.
4. Se a validação falhar, interromper. Não executar `configurarSistema()` para tentar corrigir.
5. Usar Implantar → Gerenciar implantações → editar a implantação Web App atual e publicar uma nova versão. Manter a URL e o nível de acesso já usados pelo Worker; não tornar o projeto mais permissivo.
6. Confirmar que `GAS_WEBAPP_URL` no Worker continua apontando para essa implantação. Não enviar URLs privadas, IDs ou segredos no chat.

## Primeira execução

Depois da atualização do Worker e do Apps Script:
1. Habilitar `ATTACHMENT_RECONCILIATION_ENABLED=true` no ambiente de produção.
2. Executar pelo painel, com um administrador autorizado, primeiro para um evento fictício conhecido.
3. Conferir totais, anomalias e amostras manualmente no Drive e no D1.
4. Se houver divergência, investigar antes de qualquer correção manual.
5. Não implementar reparos automáticos nesta etapa.

## Limitações

- A validação do schema verifica as tabelas e colunas esperadas, mas não substitui a confirmação no D1 real.
- A varredura GAS tem limites de 3.000 pastas e 5.000 arquivos por evento; exceder interrompe a operação.
- Pastas de módulo ausentes só são aceitas como vazias quando o D1 também não contém anexos daquele módulo.
- A inspeção de arquivos e pastas não comprova permissões herdadas do Drive.
- O comparador não verifica conteúdo interno dos documentos; usa IDs, nomes e localização lógica.
- A reconciliação não executa migrations e não modifica dados persistidos.

## Estado

Código preparado na branch `feature/drive-anexos-por-evento`. Nenhuma publicação de Worker ou Apps Script, execução de consulta remota, alteração de propriedade do Apps Script ou operação no Drive foi realizada por esta etapa.
