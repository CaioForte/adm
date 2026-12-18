# Roteiro de teste integrado — anexos por evento

## Objetivo

Validar, em ambiente isolado, upload, listagem, visualização, download, vínculo e preservação de anexos por evento e por registro.

**Este roteiro não autoriza testes no ambiente de produção.** Não usar a pasta raiz do Drive real, o D1 de produção, o Web App GAS publicado em produção ou contas administrativas reais.

## Pré-requisitos do ambiente de QA

- [ ] Worker de QA separado, com D1 de QA.
- [ ] Google Apps Script de QA implantado como Web App separado.
- [ ] Propriedade de script `CLOUDFLARE_UPLOAD_SECRET` configurada apenas no GAS de QA.
- [ ] `GAS_WEBAPP_URL` e `GAS_UPLOAD_SECRET` configurados apenas no Worker de QA.
- [ ] Pasta raiz do Drive exclusiva para QA, sem arquivos reais.
- [ ] Eventos sintéticos `QA_MTB_2026` e `QA_TRAIL_2026`.
- [ ] Administrador A com acesso apenas a `QA_MTB_2026`.
- [ ] Administrador B com acesso aos dois eventos.
- [ ] Sessão de teste expirada para validar rejeição.
- [ ] Registros sintéticos de inscrição, despesa, parcela, recebimento de patrocínio, percurso e checklist/item.
- [ ] Arquivos de teste PDF, JPG, PNG, WEBP e GPX válidos, além de arquivos com MIME/extensão adulterados.

## Matriz de testes

### Isolamento e autorização

- [ ] Administrador A consegue listar e baixar anexos do evento QA_MTB_2026.
- [ ] Administrador A recebe 403 ao tentar listar, enviar ou baixar anexos do evento QA_TRAIL_2026.
- [ ] Administrador B consegue acessar os dois eventos.
- [ ] Sessão expirada recebe 401 em todas as rotas administrativas.
- [ ] FileId de outro registro do mesmo evento não pode ser associado nem baixado.
- [ ] FileId de outro evento não pode ser associado nem baixado.
- [ ] Alterar o ID do registro, evento, checklist, item, recebimento ou parcela no payload não permite cruzar vínculos.
- [ ] Arquivo movido para fora da pasta correta deixa de ser disponibilizado.
- [ ] Arquivo enviado à lixeira deixa de ser disponibilizado.
- [ ] Pastas duplicadas de evento, módulo ou registro causam falha segura; nenhum upload deve criar arquivo em uma pasta ambígua.

### Inscrições públicas e administrativas

- [ ] Inscrição individual com documentos obrigatórios válidos.
- [ ] Inscrição em dupla com documentos válidos para os dois atletas.
- [ ] Documento ausente é rejeitado.
- [ ] Documento não solicitado pela categoria é rejeitado.
- [ ] MIME permitido com conteúdo incompatível é rejeitado.
- [ ] Extensão incompatível com o conteúdo é rejeitada.
- [ ] Arquivo acima de 5 MB é rejeitado.
- [ ] Upload administrativo lista e recupera apenas documentos da inscrição selecionada.
- [ ] Upload parcial ou falha no vínculo D1 informa os IDs preservados e não apaga os arquivos do Drive.

### Despesas e comprovantes de pagamento

- [ ] Upload de anexo na despesa correta.
- [ ] Vincular comprovante a uma parcela da mesma despesa.
- [ ] Tentar vincular arquivo de outra despesa ou evento deve falhar.
- [ ] Visualizar e baixar comprovante com sessão autorizada.
- [ ] Tentativa de excluir despesa com anexo no Drive é bloqueada.
- [ ] Tentativa de excluir despesa com vínculo no D1 é bloqueada mesmo se a pasta tiver sido movida.
- [ ] Falha na consulta ao GAS bloqueia a exclusão (fail closed).

### Patrocínios

- [ ] Criar recebimento e enviar um ou vários comprovantes.
- [ ] Cada recebimento cria sua própria pasta e numeração dentro do evento.
- [ ] Recebimentos do mesmo patrocinador continuam independentes.
- [ ] Baixar anexo somente pelo recebimento/evento vinculado.
- [ ] Comprovante legado só é acessível se estiver dentro da árvore permitida do evento.
- [ ] Excluir recebimento com comprovantes é bloqueado.
- [ ] Excluir evento com metadados de anexos é bloqueado pela FK `ON DELETE RESTRICT`.

### Checklist

- [ ] Enviar mais de um anexo ao mesmo item.
- [ ] Confirmar estrutura Evento/Checklist-NNN/Item-NNN.
- [ ] Visualizar e baixar com sessão e acesso ao evento.
- [ ] Tentar usar attachment_id de outro item ou evento deve falhar.
- [ ] Arquivar e reativar checklist não apaga anexos nem histórico.
- [ ] MIME adulterado, extensão incompatível e arquivo acima de 5 MB são rejeitados.

### Percursos / GPX

- [ ] Enviar GPX válido ao percurso correto.
- [ ] GPX inválido, arquivo sem extensão .gpx, XML com DOCTYPE/ENTITY e arquivo acima de 5 MB são rejeitados.
- [ ] Download público do GPX ativo funciona somente para o percurso/evento vinculado.
- [ ] Percurso inativo ou evento inativo não disponibiliza GPX.
- [ ] Substituir GPX mantém a versão anterior no Drive.
- [ ] Remover GPX desvincula do cadastro, mas preserva o arquivo no Drive.
- [ ] Falha ao atualizar D1 informa o ID do GPX preservado.

## Testes de falha e recuperação

- [ ] Simular falha de inserção D1 depois de upload concluído no Drive.
- [ ] Confirmar que a resposta/log identifica evento, registro e fileId do arquivo preservado.
- [ ] Simular timeout ou resposta inválida do GAS; conferir manualmente a pasta QA do registro antes de repetir upload.
- [ ] Confirmar que nenhuma falha move arquivos à lixeira ou exclui arquivos.
- [ ] Confirmar que o navegador não recebe URL direta do Google Drive.
- [ ] Confirmar que respostas de arquivos usam cache privado/no-store.

## Critérios de aprovação

A etapa integrada só pode ser considerada aprovada quando:

1. Todos os casos positivos funcionarem nos dois eventos de QA.
2. Todos os casos negativos forem bloqueados com status/erro esperado.
3. Nenhum arquivo puder ser acessado por outro evento ou registro.
4. Falhas de integração preservarem arquivos e identificadores para reconciliação.
5. Nenhum arquivo for apagado ou tornado público.
6. A migration for executada e validada somente no D1 de QA, com chaves estrangeiras ativas.
7. Os resultados e evidências forem registrados sem dados pessoais reais.

## Ordem sugerida para implantação controlada

1. Fazer backup verificável do D1 de produção e registrar a versão atual do Worker, Apps Script e painel.
2. Revisar e aprovar a migration no D1 de QA; executar lá e conferir as FKs e dados existentes.
3. Publicar o Apps Script de QA e validar as propriedades/segredos.
4. Publicar o Worker de QA e conferir comunicação Worker ↔ GAS ↔ Drive.
5. Publicar o painel de QA e executar toda a matriz acima.
6. Só depois de aprovação explícita, preparar janela de implantação de produção: migration D1, Apps Script, Worker e painel, nesta ordem, com validação entre etapas.
7. Não mover pastas antigas automaticamente. A organização histórica deve ser feita manualmente e com conferência.

## Plano de interrupção / rollback

- Se qualquer etapa de QA falhar, interromper a sequência; não avançar para produção.
- Em produção, se uma publicação falhar, interromper as próximas etapas e restaurar a versão anterior do componente que falhou, conforme o procedimento operacional aprovado.
- A migration adiciona estrutura e restrições. Não remover tabelas, colunas ou FKs como rollback improvisado.
- Não apagar arquivos do Drive para “limpar” testes ou reverter publicação.
- Restaurar backup do D1 somente com procedimento de recuperação aprovado e avaliação do impacto sobre registros criados após o backup.
- Reconciliar manualmente uploads sem vínculo usando os IDs registrados; não tentar compensação destrutiva automática.

## Estado atual

- Auditoria estática dos fluxos e validações de upload concluída na branch.
- Auditoria estática de consistência D1 x Drive concluída parcialmente; a listagem de inscrições oculta vínculos sem arquivo ativo, sem apagar metadados. Não existe reconciliador global para os demais módulos.
- 51 testes automatizados aprovados pelo GitHub Actions na execução 84 (51 aprovados, 0 falhas).
- Sintaxe do Worker e dos arquivos Apps Script aprovada.
- Nenhum teste integrado com serviços reais de produção foi executado.
- Nenhuma migration foi aplicada em produção.
- Nenhum deploy de Worker, Pages ou Apps Script foi realizado.
- Nenhuma pasta ou arquivo do Google Drive real foi alterado.


## Resultado indeterminado do upload e recuperação manual

Um timeout, queda de conexão ou resposta inválida do Apps Script pode ocorrer depois que o Google Drive já criou o arquivo. Nessa situação, o Worker pode não receber o `fileId`; portanto, não é correto afirmar que o upload falhou nem repetir automaticamente a operação.

Comportamento esperado:
- Quando o Worker recebeu o `fileId`, mas falhou ao gravar o vínculo D1, a resposta/log deve preservar o identificador e o contexto do registro para regularização.
- Quando a comunicação falha antes de o Worker receber o `fileId`, a resposta deve identificar o resultado como **indeterminado**, informando evento e registro/pasta, sem inventar um identificador.
- A interface/operação deve orientar a conferir a pasta correta no Drive antes de reenviar, para evitar duplicidade.
- Não implementar retry automático, exclusão compensatória ou movimentação de arquivos. A recuperação é manual até existir um mecanismo idempotente com identificador de requisição persistido nos dois lados.

Matriz adicional:
- [ ] Simular timeout do Worker depois de o Apps Script criar o arquivo, mas antes de entregar a resposta, inclusive na conclusão de cadastro do Atleta 2.
- [ ] Confirmar que a resposta indica resultado indeterminado e informa evento/módulo/registro.
- [ ] Conferir a pasta correta no Drive QA e localizar o arquivo sem depender de um `fileId` que não chegou ao Worker.
- [ ] Confirmar que o operador não reenvia automaticamente o mesmo arquivo.
- [ ] Simular resposta válida do Apps Script seguida de falha no INSERT D1; confirmar que o `fileId` conhecido é retornado para regularização.
- [ ] Repetir os casos em inscrições individuais/duplas, documentos administrativos, despesas, patrocínios, checklist e GPX.

**Limitação conhecida:** a sinalização de resultado indeterminado melhora a operação e evita retries cegos, mas ainda não fornece recuperação automática por chave de idempotência. A aprovação integrada exige testar os cenários acima em QA.

## Auditoria estática de consistência D1 x Google Drive

A revisão estática confirmou que os fluxos de leitura usam o vínculo do D1 para localizar o registro/evento e, em seguida, o Apps Script confere o identificador do arquivo dentro da pasta específica do registro. Isso foi verificado para despesas, patrocínios, checklist, inscrições e GPX.

Ajuste aplicado em inscrições:
- A listagem consulta os arquivos efetivamente presentes na pasta da inscrição no Drive.
- Arquivos enviados à lixeira não são reintroduzidos como novos vínculos no D1.
- A resposta da listagem passa a exibir somente IDs ainda presentes na pasta.
- Metadados antigos no D1 não são apagados automaticamente; ficam preservados para investigação, mas não são apresentados como arquivos disponíveis.

Limites da auditoria:
- Não há ainda um reconciliador global que percorra todos os registros D1 e todas as pastas Drive e produza um relatório de arquivos órfãos, ausentes ou duplicados.
- Para despesas, patrocínios e checklist, vínculos D1 cujo arquivo foi removido ou movido são detectados no momento da tentativa de leitura, que falha com segurança; não são apagados do banco.
- Upload de comprovante de despesa e vínculo à parcela são etapas separadas. Se o upload terminar e a etapa de vínculo falhar, o arquivo permanece na pasta da despesa e o operador precisa vinculá-lo novamente após validar o identificador.
- A listagem da pasta de inscrição é uma reconciliação parcial; ela não prova que todos os arquivos presentes foram originados pelo fluxo atual nem que todos os metadados históricos estão corretos.

QA obrigatório:
- [ ] Comparar, por evento e registro, a lista de IDs D1 com a lista de arquivos ativos no Drive.
- [ ] Identificar D1 apontando para arquivo ausente/na lixeira e confirmar que a interface não o apresenta como disponível.
- [ ] Identificar arquivo na pasta sem vínculo D1 e confirmar que ele não é associado automaticamente a registro incorreto.
- [ ] Validar upload de comprovante de despesa seguido de falha no vínculo à parcela e depois concluir o vínculo com o mesmo identificador, sem novo upload.
- [ ] Repetir em inscrições, despesas, patrocínios, checklist e GPX.

**Conclusão:** a autorização e a verificação de pertencimento por pasta estão cobertas estaticamente; a consistência real entre D1 e Drive ainda depende de uma execução em QA. Não executar um reconciliador amplo em produção nesta etapa.
