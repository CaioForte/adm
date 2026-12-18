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
│   ├── Patrocínios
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
- Patrocínios: cada recebimento é um lançamento independente; numeração sequencial por evento; cada lançamento aceita vários anexos.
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
