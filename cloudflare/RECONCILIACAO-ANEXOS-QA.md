# Reconciliação de anexos D1 x Google Drive — desenho QA

## Estado desta etapa

Há uma função pura de comparação em `attachment-reconciliation.js` e um coletor D1 em `attachment-reconciliation-d1.js`. O coletor recebe uma conexão D1 fornecida pelo chamador, executa apenas SELECTs parametrizados para um evento e falha integralmente se algum módulo não puder ser lido. Ele não chama Drive, Apps Script, rede ou endpoint e não altera dados.

**Ainda não existe endpoint Worker nem coletor Drive.** Não usar em produção. Nenhuma conta, raiz Drive, D1 ou configuração QA foi acessada ou alterada.

## Inventário D1

Consultas somente leitura incluídas para:
- Inscrições: `registration_documents` + `registrations`, extraindo `drive:<fileId>` e normalizando a pasta `Inscrição-NNN`.
- Despesas: `expense_payment_attachments` + `expense_payments` + `expenses`, pasta `Despesa-NNN`.
- Patrocínios: `sponsorship_receipt_attachments` + `sponsorship_receipts`, incluindo `proof_file_id` legado, pasta `Patrocínio-NNN`.
- Percursos: `routes.gpx_object_key`, pasta `Percurso-<id>`.
- Checklist: `checklist_attachments` + `checklists` + `checklist_items`, extraindo `drive:<fileId>`, pasta lógica `Checklist-NNN/Item-NNN`.

O coletor normaliza os resultados para `eventId`, `module`, `recordId`, `fileId` e `fileName`. A consulta de patrocínios executa dois parâmetros do mesmo evento para contemplar anexos novos e comprovantes legados.

## Coletor Drive pendente

O inventário Drive precisa ser obtido por listagem das pastas específicas do evento/módulo/registro, sem pesquisa global por fileId. Deve ignorar arquivos na lixeira e registrar a localização lógica observada. Pastas duplicadas, pastas ausentes e falhas de permissão devem ser erros explícitos, nunca convertidos em lista vazia. A função atual do GAS para resolver pasta individual rejeita duplicatas, mas não oferece ainda um inventário recursivo por módulo.

## Status da comparação

- `OK`: vínculo D1 corresponde ao arquivo na pasta esperada.
- `D1_LINK_WITHOUT_DRIVE_FILE`: D1 referencia arquivo não encontrado no inventário ativo.
- `DRIVE_FILE_WITHOUT_D1_LINK`: arquivo ativo encontrado na pasta sem vínculo D1.
- `DUPLICATE_LINK`: vínculo repetido no inventário D1.
- `DUPLICATE_DRIVE_FILE`: arquivo repetido na pasta esperada.
- `WRONG_FOLDER`: mesmo fileId encontrado associado a outra localização lógica.
- `INVALID_REFERENCE`: campos incompletos ou evento divergente.

## Controles obrigatórios antes de um coletor integrado

1. Provisionar Worker QA, D1 QA, Apps Script QA e raiz Drive exclusiva `ITMR-QA-ANEXOS`.
2. Configurar `APP_ENV=QA` e `DRIVE_ROOT_FOLDER_ID` no Apps Script QA; confirmar que a raiz é a pasta QA.
3. Usar apenas dados sintéticos e uma conta QA com acesso restrito.
4. Exigir sessão administrativa e autorização explícita para o evento; não criar rota pública.
5. Executar por um evento por vez, com paginação, limite de registros/arquivos e timeout controlado.
6. Em qualquer falha de listagem, interromper a execução e marcar o módulo como incompleto; nunca interpretar falha como ausência de arquivos.
7. Não incluir conteúdo, links públicos ou credenciais no relatório.
8. Manter execução estritamente somente leitura: apenas SELECT no D1 e listagem no Drive.
9. Não criar reparo automático, mover, excluir, alterar permissões ou atualizar vínculos.
10. Exportar relatório para revisão manual e registrar data, evento, módulos completos/incompletos e totais.

## Limitações conhecidas

- As consultas foram derivadas do schema de referência e dos usos atuais no Worker; ainda precisam ser executadas contra um D1 QA provisionado para confirmar compatibilidade com o schema efetivamente aplicado.
- A consulta de inscrições usa `registration_number` convertido para número para formar a pasta-base. Inscrições de dupla compartilham pasta, portanto o inventário D1 pode repetir arquivos comuns entre os dois atletas; essa condição exige deduplicação por pasta/fileId na etapa de integração, sem classificar automaticamente como duplicidade real.
- A reconciliação de patrocínios inclui `proof_file_id` legado. `proof_url` sem fileId não pode ser verificado automaticamente.
- Não há ainda coletor Drive nem execução integrada.
- Arquivos órfãos e ausências só podem ser confirmados quando todas as pastas do evento forem inventariadas com sucesso.
- A auditoria não substitui revisão de compartilhamentos herdados do Drive.

## Segurança e preservação

O coletor recebe conexão D1 já criada pelo chamador e só chama `prepare(...).bind(...).all()` em consultas SELECT fixas. Não há mutações D1, operações Drive, alteração de permissões, exclusão ou movimentação de arquivos. Nenhuma publicação ou execução em produção foi realizada.
