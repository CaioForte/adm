# Reconciliação de anexos D1 x Google Drive — desenho QA

## Estado desta etapa

Foi criada uma função pura em `attachment-reconciliation.js` para comparar dois inventários previamente coletados. Ela não consulta D1, não chama Apps Script, não acessa Google Drive e não executa reparos. Os testes usam somente fixtures sintéticas.

**Não existe endpoint Worker para executar a reconciliação.** Não usar em produção. Nenhuma conta, raiz Drive, D1 ou configuração QA foi acessada ou alterada.

## Contrato de entrada

O coletor QA futuro deverá produzir dois arrays, limitados a um único evento:

- `d1Links`: `eventId`, `module`, `recordId`, `fileId`, opcionalmente `fileName`.
- `driveFiles`: mesmos campos, opcionalmente `fileName` e `trashed`.

Módulos normalizados: `INSCRICOES`, `DESPESAS`, `PATROCINIOS`, `PERCURSOS`, `CHECKLIST`.

Mapeamento de origem esperado:
- Inscrições: `registrations` + `registration_documents`, com `object_key` no formato `drive:<fileId>`.
- Despesas: `expenses` + `expense_payments` + `expense_payment_attachments`; validar o vínculo com a despesa e o evento.
- Patrocínios: `sponsorship_receipts` + `sponsorship_receipt_attachments`; manter compatibilidade explícita com comprovantes legados, sem tratar URL antiga como arquivo enumerável.
- Percursos: `routes.gpx_object_key`; somente percursos com GPX vinculado.
- Checklist: `checklists` + `checklist_items` + `checklist_attachments`; validar evento, checklist e item.

O inventário Drive deve ser obtido por listagem das pastas específicas do evento/módulo/registro, sem pesquisa global por fileId. Deve ignorar arquivos na lixeira e registrar a localização lógica observada. Pastas duplicadas, pastas ausentes e falhas de permissão devem ser erros explícitos, nunca convertidos em lista vazia.

## Status

- `OK`: vínculo D1 corresponde ao arquivo na pasta esperada.
- `D1_LINK_WITHOUT_DRIVE_FILE`: D1 referencia arquivo não encontrado no inventário ativo.
- `DRIVE_FILE_WITHOUT_D1_LINK`: arquivo ativo sem vínculo D1.
- `DUPLICATE_LINK`: vínculo repetido no inventário D1.
- `DUPLICATE_DRIVE_FILE`: arquivo repetido na pasta esperada.
- `WRONG_FOLDER`: mesmo fileId encontrado associado a outra localização lógica.
- `INVALID_REFERENCE`: campos incompletos ou evento divergente.

O relatório não tenta inferir duplicidade pelo nome do arquivo. O identificador primário é o fileId.

## Controles obrigatórios antes de um coletor real

1. Provisionar Worker QA, D1 QA, Apps Script QA e raiz Drive exclusiva `ITMR-QA-ANEXOS`.
2. Configurar `APP_ENV=QA` e `DRIVE_ROOT_FOLDER_ID` no Apps Script QA; confirmar que a raiz é a pasta QA.
3. Usar apenas dados sintéticos e uma conta de serviço/usuário QA com acesso restrito.
4. Exigir sessão administrativa e autorização explícita para o evento; não criar rota pública.
5. Executar por um evento por vez, com paginação, limite de registros/arquivos e timeout controlado.
6. Em qualquer falha de listagem, interromper a execução e marcar o módulo como incompleto; nunca interpretar falha como ausência de arquivos.
7. Não incluir conteúdo, links públicos ou credenciais no relatório. Expor apenas IDs, nomes estritamente necessários e status.
8. Manter execução estritamente somente leitura: apenas SELECT no D1 e listagem no Drive.
9. Não criar reparo automático, mover, excluir, alterar permissões ou atualizar vínculos.
10. Exportar relatório para revisão manual e registrar data, evento, módulos completos/incompletos e totais.

## Limitações conhecidas

- A função pura não valida autenticação, ACLs, existência real de pastas nem integridade das consultas SQL.
- Não há ainda coletor D1/Apps Script nem endpoint QA.
- A reconciliação de patrocínios deve distinguir anexos novos da tabela múltipla e os campos legados `proof_file_id`/`proof_url`.
- A listagem de arquivos de Drive precisa percorrer todas as páginas/itens retornados pelo serviço e falhar explicitamente em erro.
- Arquivos órfãos e ausências só podem ser confirmados quando todos os registros e todas as pastas do evento forem inventariados com sucesso.
- Esta especificação não substitui revisão de compartilhamentos herdados do Drive.

## Segurança e preservação

Esta etapa não altera Worker de produção, Apps Script, D1, Google Drive ou permissões. Nenhum arquivo é movido ou excluído. A função recebe dados em memória e devolve um relatório congelado, com `readOnly: true` e `repairPerformed: false`.
