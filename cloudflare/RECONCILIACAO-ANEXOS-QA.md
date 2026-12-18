# Reconciliação de anexos D1 x Google Drive — desenho QA

## Estado desta etapa

Implementados:
- Comparador puro em `attachment-reconciliation.js`.
- Junção/validação dos dois inventários em `attachment-reconciliation-merge.js`, com testes de completude por módulo.
- Coletor D1 em `attachment-reconciliation-d1.js`, com SELECTs parametrizados por evento.
- Ação interna GAS `reconcileAttachmentInventoryQAWorker` e função `reconciliarInventarioAnexosQAWorker_`, restritas a `APP_ENV=QA), somente leitura.

O coletor GAS enumera as pastas de evento/módulo/registro/item, ignora arquivos na lixeira, detecta nomes de pastas duplicados, limita a varredura a 3.000 pastas e 5.000 arquivos e informa arquivos encontrados fora das pastas de registro/item. Pastas ausentes deixam o inventário incompleto. Falhas e limites interrompem a execução; não são convertidos em inventário vazio.

Já existem o comparador puro, a função de junção, o orquestrador e a rota `POST /admin/attachments/reconcile`. A rota exige sessão administrativa, autorização para o evento e as flags `APP_ENV=QA` e `QA_ATTACHMENT_RECONCILIATION_ENABLED=true`. Fora desse ambiente, responde 404. O orquestrador executa SELECTs D1, chama a ação GAS somente leitura e não realiza reparos. **O fluxo ainda não foi executado**: depende de Worker/D1/GAS/Drive QA provisionados, publicação manual do Web App GAS QA e validação do schema real. Não usar em produção. Nenhuma conta, raiz Drive, D1 ou configuração QA foi acessada ou alterada.

## Inventário D1

Consultas somente leitura incluídas para:
- Inscrições: `registration_documents` + `registrations`, extraindo `drive:<fileId>` e normalizando a pasta `Inscrição-NNN`.
- Despesas: `expense_payment_attachments` + `expense_payments` + `expenses`, pasta `Despesa-NNN`.
- Patrocínios: `sponsorship_receipt_attachments` + `sponsorship_receipts`, incluindo `proof_file_id` legado, pasta `Patrocínio-NNN`.
- Percursos: `routes.gpx_object_key`, pasta `Percurso-<id>`.
- Checklist: `checklist_attachments` + `checklists` + `checklist_items`, extraindo `drive:<fileId>`, pasta lógica `Checklist-NNN/Item-NNN`.

## Inventário Drive QA

A ação GAS exige `CLOUDFLARE_UPLOAD_SECRET` e rejeita qualquer `APP_ENV` diferente de QA antes de obter a raiz do Drive. Usa a raiz já configurada e não cria, move, remove ou altera arquivos/permissões. Cada módulo retorna `complete`; uma pasta ausente deixa o módulo incompleto. Pastas duplicadas e limites excedidos interrompem a ação com erro. Arquivos diretamente dentro da pasta do módulo ou diretamente na pasta Checklist são reportados como anomalias, sem serem classificados como órfãos automaticamente.

## Integração pendente

Ainda falta uma função orquestradora QA no Worker que:
1. valide sessão administrativa e acesso ao evento;
2. confirme que o Worker está ligado a D1 QA (binding/ambiente explícito, sem inferir pelo nome do evento);
3. execute o coletor D1 e a ação GAS QA;
4. recuse qualquer inventário incompleto;
5. normalize a localização observada do Drive e compare os inventários;
6. deduplique a pasta compartilhada por inscrições em dupla sem esconder vínculos inconsistentes;
7. devolva relatório somente leitura, sem expor URLs ou conteúdo.

Configuração necessária no Worker QA: `APP_ENV=QA`, `QA_ATTACHMENT_RECONCILIATION_ENABLED=true`, `CORS_ALLOWED_ORIGINS` com a origem exata do painel QA, binding `DB` apontando ao D1 QA, `GAS_WEBAPP_URL` apontando ao Web App QA e `GAS_UPLOAD_SECRET` com segredo exclusivo. O template `wrangler.qa.example.jsonc` contém placeholders. O Apps Script QA exige `APP_ENV=QA`, `DRIVE_ROOT_FOLDER_ID` da raiz `ITMR-QA-ANEXOS` e `CLOUDFLARE_UPLOAD_SECRET` igual ao secret do Worker QA. A publicação do Web App GAS é manual pelo proprietário do projeto.

## Status da comparação

- `OK`: vínculo D1 corresponde ao arquivo na pasta esperada.
- `D1_LINK_WITHOUT_DRIVE_FILE`: D1 referencia arquivo não encontrado no inventário ativo.
- `DRIVE_FILE_WITHOUT_D1_LINK`: arquivo ativo encontrado na pasta sem vínculo D1.
- `DUPLICATE_LINK`: vínculo repetido no inventário D1.
- `DUPLICATE_DRIVE_FILE`: arquivo repetido na pasta esperada.
- `WRONG_FOLDER`: mesmo fileId encontrado associado a outra localização lógica.
- `INVALID_REFERENCE`: campos incompletos ou evento divergente.

## Limitações conhecidas

- Antes das consultas, o orquestrador executa `PRAGMA table_info` somente leitura em 11 tabelas e exige todas as colunas utilizadas. As consultas D1 derivam dos usos atuais no Worker; precisam ser executadas contra D1 QA provisionado para confirmar compatibilidade com o schema efetivamente aplicado. O schema de referência versionado não contém todas as tabelas atuais de despesas, então o validador deve apontar qualquer ausência sem tentar criar tabelas.
- A consulta de inscrições usa `registration_number` convertido para número para formar a pasta-base. Inscrições de dupla compartilham pasta; o SQL agrupa por pasta/fileId e compara `COUNT(*)` com `COUNT(DISTINCT registration_id)`. Assim, o mesmo arquivo vinculado uma vez a cada atleta da dupla é consolidado como um único arquivo físico; repetição dentro do mesmo registro continua marcada como `DUPLICATE_LINK`.
- A reconciliação de patrocínios inclui `proof_file_id` legado. `proof_url` sem fileId não pode ser verificado automaticamente.
- O coletor Drive usa os iteradores do DriveApp; limites de varredura interrompem a execução. Para volumes acima dos limites, será necessário implementar paginação controlada via Drive API no ambiente QA.
- A auditoria não substitui revisão de compartilhamentos herdados do Drive.

## Segurança e preservação

Os coletores são somente leitura. O D1 usa SELECTs fixos. O GAS lista pastas/arquivos e verifica a lixeira, sem alterar Drive. Nenhum reparo automático, publicação ou execução em produção foi realizada.


## Rota de reconciliação QA

- Método/caminho: `POST /admin/attachments/reconcile`.
- Payload: `{ token, evento }`.
- Autorização: sessão administrativa válida e acesso ao evento solicitado.
- Proteção de ambiente: exige `APP_ENV=QA` e `QA_ATTACHMENT_RECONCILIATION_ENABLED=true`; em qualquer outro caso retorna 404 antes de consultar sessão ou serviços.
- O endpoint retorna relatório somente leitura; não cria, atualiza, remove, move ou altera permissões.
- O CORS usa `CORS_ALLOWED_ORIGINS` quando configurado; sem essa variável mantém a lista padrão atual do Worker.
- A execução real depende de D1 QA e Apps Script QA publicados e configurados manualmente.

## Conferências de schema antes da primeira execução

O schema de referência versionado não contém todas as tabelas atuais usadas pelo Worker, incluindo `expense_payments` e `expense_payment_attachments`; a consulta de despesas segue os nomes/colunas usados no Worker, mas precisa ser validada no D1 QA real. A migration de patrocínios múltiplos adiciona `receipt_number` e `sponsorship_receipt_attachments`; deve ser aplicada apenas no D1 QA depois da confirmação do schema-base. Não executar essas consultas nem migrations em produção como forma de validação.
