# Organização de anexos por evento

## Estrutura no Google Drive

Cada evento possui sua própria pasta na raiz configurada em `DRIVE_ROOT_FOLDER_ID`.

```text
GOOGLE DRIVE
├── MTB2026
│   ├── Inscrições
│   │   └── Inscrição-001
│   ├── Despesas
│   │   └── Despesa-001
│   ├── Patrocínio
│   │   └── Patrocínio-001
│   ├── Percurso
│   │   └── Percurso-<id-do-percurso>
│   └── Checklist
│       └── Checklist-001
│           └── Item-001
└── OUTROEVENTO
    └── ...
```

Os nomes de evento são validados por formato e o vínculo real do evento é confirmado no Worker/D1. Não há lista fixa de eventos permitidos.

## Armazenamento por módulo

- Inscrições: número sequencial independente por evento; documentos públicos, uploads administrativos, listagem e visualização usam a pasta da inscrição.
- Despesas: número da despesa dentro do evento; anexos e comprovantes de pagamento usam a pasta da despesa.
- Patrocínio: cada recebimento é um lançamento independente; numeração sequencial por evento; cada lançamento aceita vários anexos.
- Percurso: cada percurso possui uma pasta identificada por seu ID estável; o GPX só pode ser lido ou removido se estiver dentro da pasta do percurso indicado.
- Checklist: pasta do checklist e subpasta por item; anexos continuam vinculados ao item individual.

## Privacidade e compatibilidade

- Documentos de inscrição são privados no Drive. A visualização administrativa ocorre pela rota autenticada do Apps Script; uploads novos não concedem acesso público por link.
- A leitura de comprovantes legados de patrocínio permanece temporariamente compatível com os registros já gravados no D1. Novos comprovantes usam a pasta individual e a tabela de anexos.

## Migração e publicação

1. Não mover nem excluir pastas antigas automaticamente. A organização antiga permanece no Drive para movimentação manual.
2. Antes de publicar o Worker, executar uma única vez `cloudflare/migracao-patrocinios-anexos-multiplos.sql` no D1 do ambiente. A migração numera os recebimentos existentes por evento e cria a tabela de anexos.
3. Atualizar/publicar o Google Apps Script somente depois de validar o código na branch.
4. Publicar o Worker somente depois da migração D1 e da atualização do Apps Script.
5. Publicar o painel junto com o Worker correspondente.
6. Testar upload, listagem, visualização, download, remoção e isolamento entre eventos/lançamentos.

Nenhuma publicação ou execução da migração D1 é feita por esta branch.

## Proteção contra exclusão com anexos

- Despesas: antes de excluir, o Worker consulta o Apps Script, que verifica os arquivos existentes na pasta individual da despesa no Google Drive. Se houver anexos, se a consulta falhar ou se a integração não estiver configurada, a exclusão é bloqueada. A verificação também respeita o acesso do administrador ao evento.
- Patrocínios: a exclusão do recebimento é bloqueada quando há anexos na tabela nova ou comprovante legado vinculado (proof_file_id/proof_url). Nenhum arquivo é apagado.
- Checklist: a gestão existente arquiva e reativa checklists; não há exclusão física de checklist/item no fluxo revisado. Os anexos permanecem associados ao item.
- Inscrições: não foi identificado endpoint administrativo de exclusão de inscrição no Worker revisado. Em falhas de envio parcial de documentos ou de criação do checkout, os arquivos já enviados agora permanecem no Drive e são registrados no log para conferência; não são enviados à lixeira. A compensação de cadastro no Worker remove apenas vínculos/metadados D1, não arquivos do Drive.
- Percursos: remover o GPX do cadastro apenas desvincula o arquivo do percurso; a versão original permanece na pasta do percurso no Drive. Ao substituir um GPX, a versão anterior também permanece preservada. A validação usa evento e ID do percurso. Nenhuma dessas ações exclui fisicamente o arquivo.

A política é preservar os arquivos: nenhum bloqueio de exclusão move ou apaga documentos. Registros com anexos devem ser arquivados ou tratados por procedimento seguro antes de qualquer remoção definitiva.


## Integridade referencial dos anexos de patrocínio

A tabela `sponsorship_receipt_attachments` usa chaves estrangeiras com `ON DELETE RESTRICT` para o recebimento e para o evento. Assim, mesmo que algum fluxo tente remover diretamente o recebimento ou o evento, o D1 impede a exclusão enquanto houver metadados de anexos vinculados. A proteção do Worker continua sendo a primeira barreira; a restrição do banco é uma segunda barreira contra exclusões acidentais.

Comprovantes legados continuam sendo recuperados somente quando o `fileId` está associado ao recebimento no D1 e o administrador tem acesso ao evento. Além disso, a leitura legada agora exige que o arquivo esteja dentro da pasta raiz do evento no Google Drive (incluindo subpastas legadas, com profundidade limitada). Arquivos antigos que estejam fora da pasta do respectivo evento deixam de ser disponibilizados por segurança; devem ser conferidos e organizados manualmente, sem movimentação automática. Novos cadastros e edições não aceitam mais `proof_file_id`, `proof_file_name` ou `proof_url` enviados pelo cliente; os campos legados existentes são preservados apenas para leitura e compatibilidade, enquanto novos anexos usam a tabela própria por recebimento.


## Preservação em falhas e remoção de GPX

- O Apps Script não envia mais à lixeira os documentos de inscrição já enviados quando ocorre falha parcial de upload, falha no checkout ou ausência de URL de pagamento. Os IDs são registrados no log para conferência administrativa.
- A remoção manual de GPX desvincula o arquivo do percurso no D1, mas mantém o arquivo no Google Drive.
- A substituição de GPX mantém a versão anterior na pasta individual do percurso. A nova versão passa a ser a versão ativa no cadastro.
- A rotina interna antiga de exclusão de GPX foi neutralizada: valida o vínculo do arquivo, mas não executa exclusão física.


## Links diretos do Google Drive

As respostas administrativas de despesas e patrocínios não expõem mais os campos legados `drive_url`/`proof_url`. A interface de despesas e patrocínios abre comprovantes somente pelos endpoints autenticados do Worker, que validam sessão, evento e vínculo do arquivo. Não há fallback para URL direta do Drive no navegador.

## Rastreabilidade de uploads sem vínculo no D1

- Inscrições: o Worker registra em memória os IDs retornados pelo Drive antes de inserir cada vínculo em `registration_documents`. Se a etapa seguinte falhar, os registros D1 da tentativa são compensados, mas os arquivos permanecem no Drive; os IDs são enviados ao log e à resposta de erro para conferência.
- Checklist: se o upload concluir e a gravação do histórico ou de `checklist_attachments` falhar, a resposta informa o ID do arquivo preservado, evento, checklist e item.
- Patrocínios: se o upload concluir e a inserção em `sponsorship_receipt_attachments` falhar, a resposta e o log informam o ID preservado e o recebimento correspondente.
- Pagamentos de despesas: se o arquivo já enviado não puder ser vinculado à parcela, a resposta e o log preservam o ID, evento e parcela para regularização.
- Percursos: se o GPX for criado no Drive e a atualização do vínculo em `routes` falhar, o Worker informa o ID do arquivo preservado e o percurso.
- Essas informações ajudam na reconciliação manual, mas não substituem uma rotina de inventário de órfãos. Não há exclusão automática, nem tentativa de compensação destrutiva.
- Respostas perdidas, timeout após o Drive criar o arquivo ou resposta inválida do Apps Script ainda podem exigir conferência manual da pasta individual do registro. Nenhuma operação automática de varredura ou movimentação foi criada.


## Proteções adicionais da auditoria

- A migration de anexos de patrocínio usa `ON DELETE RESTRICT` tanto para o recebimento quanto para o evento. Assim, o D1 não apaga metadados de anexos em cascata caso tentem excluir o evento.
- Despesas: a exclusão verifica primeiro os vínculos existentes em `expense_payment_attachments` no D1 e bloqueia a operação se houver comprovantes associados. Depois, também verifica a pasta individual no Google Drive; se a consulta falhar, a exclusão é bloqueada.
- Comprovantes de parcelas: antes de inserir `expense_payment_attachments`, o Worker consulta o Apps Script com segredo interno para confirmar que o `fileId` existe, não está na lixeira e pertence à pasta `Evento/Despesas/Despesa-NNN`. Arquivos de outra despesa, mesmo dentro do mesmo evento, não podem ser associados à parcela. O campo legado `drive_url` não recebe mais URL fornecida pelo cliente.
- Testes estáticos de isolamento e preservação estão em `tests/attachments-event-isolation.test.mjs`.
- Inscrições: se o upload terminar no Drive, mas a gravação do vínculo no D1 falhar, o Worker informa o ID preservado para reconciliação manual.
- O fluxo legado de upload de inscrição não retorna mais URL direta do Drive e exige o código do evento; não assume MTB2026 como padrão.

- Validação de conteúdo dos uploads: Worker e Apps Script verificam tamanho real (até 5 MB), Base64, MIME permitido e assinatura binária para PDF, JPG, PNG e WEBP (quando permitido pelo módulo). Isso impede que apenas a extensão ou o MIME declarado pelo navegador determine o tipo real do arquivo. O GPX segue fluxo próprio de percurso.
- Os testes automatizados incluem fixtures binárias válidas e inválidas para os validadores, inclusive bytes assinados retornados pelo Apps Script.
- O endpoint legado `uploadArquivo` do Apps Script também aplica a validação binária de MIME e tamanho, exige evento informado e não usa mais MTB2026 como fallback.
- Quando o nome enviado contém extensão, o Apps Script também confere se ela é compatível com o MIME e a assinatura binária. Arquivos sem extensão recebem a extensão determinada pelo tipo validado.
- Documentos obrigatórios enviados no cadastro público também são revalidados no Apps Script antes da criação dos arquivos no Drive, além da validação já feita pelo Worker. Isso cobre os documentos de cada atleta em inscrições individuais e em dupla.


## Recuperação de uploads com resposta perdida

A auditoria adicional reforçou os handlers de upload do Worker para não tratar timeout, resposta inválida ou retorno de erro do Apps Script como prova de que nenhum arquivo foi criado. Quando o identificador do arquivo não chega ao Worker, a resposta agora identifica o resultado como indeterminado, inclui o evento e o registro/pasta, e orienta conferir a pasta antes de reenviar. Quando o identificador já foi recebido e o vínculo D1 falha, o identificador conhecido continua sendo retornado para regularização manual.

O rastreamento foi aplicado aos fluxos de inscrição pública, conclusão de cadastro do Atleta 2, documentos administrativos, despesas, patrocínios, checklist e GPX. Não foi criado retry automático nem mecanismo de idempotência; a recuperação continua manual até que uma chave de requisição persistida no Worker e no Apps Script seja implementada e validada em QA.
