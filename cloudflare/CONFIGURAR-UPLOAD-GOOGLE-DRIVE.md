# Configuração segura do upload de comprovantes

Esta versão faz o upload passar pelo Cloudflare Worker. O Worker valida a sessão administrativa e encaminha o arquivo ao Apps Script usando um segredo interno. Os arquivos continuam no Google Drive; parcelas, vínculos e descrições continuam no D1.

## 1. Gerar um segredo exclusivo

Gere um segredo aleatório, forte e exclusivo para esta integração. Não reutilize senhas, tokens de usuário ou valores publicados em exemplos.

**Não copie um segredo de exemplo deste documento.** O valor deve ser criado por você e mantido em sigilo.

## 2. Configurar o Cloudflare Worker

No Worker `itaitinga-mtb-api`, configure:

- `GAS_WEBAPP_URL` (variável): URL `/exec` atual do Web App do Apps Script.
- `GAS_UPLOAD_SECRET` (secret): o segredo aleatório gerado no passo 1.

## 3. Configurar o Apps Script

Em **Configurações do projeto > Propriedades do script**, adicione:

- Propriedade: `CLOUDFLARE_UPLOAD_SECRET`
- Valor: exatamente o mesmo segredo configurado em `GAS_UPLOAD_SECRET` no Worker.

Salve e publique uma nova versão da implantação do Web App, se houver alteração no código.

## 4. Publicar

1. Atualize o Worker com `cloudflare/worker.js`.
2. Atualize o Apps Script com `backend/Codigo.gs` e `backend/Despesas.gs` e publique nova versão.
3. Atualize o Pages com os arquivos deste ZIP.

Não execute SQL novamente. Não altera tabelas D1 e mantém os arquivos no Google Drive.

O token administrativo não é enviado ao Apps Script: o Worker valida a sessão e usa o segredo interno servidor-a-servidor. Não coloque o segredo no JavaScript do Pages.

## Cuidados

- Não salve o segredo em arquivos do repositório, exemplos, prints ou documentação.
- Não compartilhe o segredo em conversas ou chamados.
- Se houver suspeita de exposição, gere outro valor e atualize os dois lados da integração.
