# Reconciliação de anexos D1 x Google Drive — desenho QA

## Estado desta etapa

Implementados:
- Comparador puro em `attachment-reconciliation.js`.
- Junção/validação dos dois inventários em `attachment-reconciliation-merge.js`, com testes de completude por módulo.
- Coletor D1 em `attachment-reconciliation-d1.js`, com SELECTs parametrizados por evento.
- Ação interna GAS `reconcileAttachmentInventoryQAWorker` e função `reconciliarInventarioAnexosQAWorker_`, restritas a `APP_ENV=QA), somente leitura.

O coletor GAS enumera as pastas de evento/módulo/registro/item, ignora arquivos na lixeira, detecta nomes de pastas duplicados, limita a varredura a 3.000 pastas e 5.000 arquivos e informa arquivos encontrados fora das pastas de registro/item. Pastas ausentes deixam o inventário incompleto. Falhas e limites interrompem a execução; não são convertidos em inventário vazio.

**Ainda não existe endpoint Worker nem orquestrador operacional que execute os coletores e una os dois inventários.** A função pura de junção já foi implementada e testada isoladamente; ela não acessa serviços externos. Não usar em produção. Nenhuma conta, raiz Drive, D1 ou configuração QA foi acessada ou alterada.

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

Essa integração depende de QA provisionado: Worker QA, D1 QA, Apps Script QA e raiz exclusiva `ITMR-QA-ANEXOS`. Não se deve apontar a integração para os bindings/segredos de produção.

## Status da comparação

- `OK`: vínculo D1 corresponde ao arquivo na pasta esperada.
- `D1_LINK_WITHOUT_DRIVE_FILE`: D1 referencia arquivo não encontrado no inventário ativo.
- `DRIVE_FILE_WITHOUT_D1_LINK`: arquivo ativo encontrado na pasta sem vínculo D1.
- `DUPLICATE_LINK`: vínculo repetido no inventário D1.
- `DUPLICATE_DRIVE_FILE`: arquivo repetido na pasta esperada.
- `WRONG_FOLDER`: mesmo fileId encontrado associado a outra localização lógica.
- `INVALID_REFERENCE`: campos incompletos ou evento divergente.

## Limitações conhecidas

- As consultas D1 derivam do schema de referência e dos usos atuais no Worker; precisam ser executadas contra D1 QA provisionado para confirmar compatibilidade com o schema efetivamente aplicado.
- A consulta de inscrições usa `registration_number` convertido para número para formar a pasta-base. Inscrições de dupla compartilham pasta; portanto, o inventário D1 pode repetir arquivos comuns entre atletas. A integração deve deduplicar por pasta/fileId sem classificar automaticamente como duplicidade real.
- A reconciliação de patrocínios inclui `proof_file_id` legado. `proof_url` sem fileId não pode ser verificado automaticamente.
- O coletor Drive usa os iteradores do DriveApp; limites de varredura interrompem a execução. Para volumes acima dos limites, será necessário implementar paginação controlada via Drive API no ambiente QA.
- A auditoria não substitui revisão de compartilhamentos herdados do Drive.

## Segurança e preservação

Os coletores são somente leitura. O D1 usa SELECTs fixos. O GAS lista pastas/arquivos e verifica a lixeira, sem alterar Drive. Nenhum reparo automático, publicação ou execução em produção foi realizada.
