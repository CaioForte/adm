import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

const read = (file) => readFileSync(resolve(process.cwd(), file), "utf8");
const worker = read("cloudflare/worker.js");
const codigo = read("backend/Codigo.gs");
const despesas = read("backend/Despesas.gs");
const migration = read("cloudflare/migracao-patrocinios-anexos-multiplos.sql");

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Função ausente: ${name}`);
  const next = source.indexOf("\nfunction ", start + 1);
  return source.slice(start, next === -1 ? undefined : next);
}

function asyncFunctionSource(source, name) {
  const start = source.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `Função ausente: ${name}`);
  const next = source.indexOf("\nasync function ", start + 1);
  const nextSync = source.indexOf("\nfunction ", start + 1);
  const ends = [next, nextSync].filter((n) => n !== -1);
  return source.slice(start, ends.length ? Math.min(...ends) : undefined);
}

test("despesas: download exige sessão, acesso ao evento e vínculo D1 do arquivo", () => {
  const handler = asyncFunctionSource(worker, "obterArquivoAnexoDespesa");
  assert.match(handler, /validarSessao\(body\.token,\s*env\)/);
  assert.match(handler, /acessoEventoPermitido\(admin,\s*evento,\s*env\)/);
  assert.match(handler, /WHERE a\.drive_file_id=\? AND e\.event_id=\?/);
  assert.match(handler, /getExpensePaymentAttachmentWorker/);
  assert.match(handler, /numero:vinculo\.expense_number/);
  const gas = functionSource(despesas, "obterAnexoDespesaWorker_");
  assert.match(gas, /obterPastaEventoModuloRegistro_\(evento,\s*"DESPESAS"/);
  assert.match(gas, /obterArquivoDaPastaRegistro_\(pasta,\s*fileId\)/);
  assert.match(gas, /!arquivo \|\| arquivo\.isTrashed\(\)/);
});

test("patrocínios: download valida o recebimento e o evento antes de consultar o Drive", () => {
  const handler = asyncFunctionSource(worker, "obterArquivoComprovantePatrocinio");
  assert.match(handler, /validarSessao\(body\.token,\s*env\)/);
  assert.match(handler, /acessoEventoPermitido\(admin,\s*evento,\s*env\)/);
  assert.match(handler, /proof_file_id=\? AND event_id=\?/);
  assert.match(handler, /a\.drive_file_id=\? AND a\.event_id=\?/);
  assert.match(handler, /recebimentoId:vinculo\.id/);
  const gas = functionSource(despesas, "obterAnexoPatrocinioWorker_");
  assert.match(gas, /"PATROCINIOS",\s*"Patrocínio-"/);
  assert.match(gas, /obterArquivoDaPastaRegistro_\(pasta,\s*fileId\)/);
  assert.match(gas, /!arquivo \|\| arquivo\.isTrashed\(\)/);
});

test("checklist: anexo precisa pertencer ao evento, checklist e item do vínculo D1", () => {
  const handler = asyncFunctionSource(worker, "obterAnexoChecklist");
  assert.match(handler, /validarSessao\(body\.token,\s*env\)/);
  assert.match(handler, /c\.checklist_id=a\.checklist_id AND c\.event_id=a\.event_id/);
  assert.match(handler, /i\.checklist_item_id=a\.checklist_item_id AND i\.checklist_id=a\.checklist_id/);
  assert.match(handler, /acessoEventoPermitido\(admin,\s*file\.event_id,\s*env\)/);
  assert.match(handler, /checklistId:file\.checklist_id,itemId:file\.checklist_item_id/);
  const gas = functionSource(despesas, "obterAnexoChecklistWorker_");
  assert.match(gas, /"CHECKLIST",\s*"Checklist-"/);
  assert.match(gas, /obterPastaFilhaChecklistUnica_\(pastaChecklist,\s*"Item-"/);
  assert.match(gas, /obterArquivoDaPastaRegistro_\(pastaItem,\s*fileId\)/);
});

test("GPX: leitura pública ainda restringe percurso ao evento e valida pasta exata no Drive", () => {
  const handler = asyncFunctionSource(worker, "baixarGpxPercurso");
  assert.match(handler, /WHERE r\.id=\? AND r\.event_id=\? AND r\.active=1 AND e\.active=1/);
  assert.match(handler, /eventId:evento,routeId/);
  const gas = functionSource(codigo, "obterRouteGpxWorker_");
  assert.match(gas, /obterPastaPercursosWorker_\(evento,\s*routeId,\s*false\)/);
  assert.match(gas, /obterArquivoDaPastaRegistro_\(pasta,\s*fileId\)/);
  assert.match(gas, /!arquivo \|\| arquivo\.isTrashed\(\)/);
  assert.match(gas, /\.gpx\$\/i\.test\(arquivo\.getName\(\)\)/);
});

test("comprovante legado de patrocínio não é buscado por ID global no Drive", () => {
  const gas = functionSource(despesas, "obterAnexoPatrocinioLegadoWorker_");
  assert.match(gas, /getFoldersByName\(evento\)/);
  assert.match(gas, /pastasEvento\.hasNext\(\)/);
  assert.match(gas, /localizar\(pastaEvento,\s*0\)/);
  assert.match(gas, /profundidade > 8/);
  assert.match(gas, /!arquivo\.isTrashed\(\)/);
  assert.doesNotMatch(gas, /DriveApp\.getFileById/);
});

test("rotas administrativas de anexos não aceitam acesso sem autenticação de evento", () => {
  const routes = [
    ["/admin/sponsorship-file", "obterArquivoComprovantePatrocinio"],
    ["/admin/catalog", "gerenciarCatalogo"],
  ];
  for (const [route, handler] of routes) {
    const index = worker.indexOf(`url.pathname === "${route}"`);
    assert.notEqual(index, -1, `Rota ausente: ${route}`);
    const block = worker.slice(index, index + 650);
    assert.match(block, /validarAcessoEventoRequisicao/);
    assert.ok(block.includes(handler), `Handler incorreto ou ausente em ${route}`);
  }
});

test("respostas com anexos mantêm cache privado e não expõem URL direta do Drive", () => {
  for (const name of ["obterAnexoChecklist", "obterArquivoAnexoDespesa", "obterArquivoComprovantePatrocinio", "baixarGpxPercurso"]) {
    const handler = asyncFunctionSource(worker, name);
    assert.match(handler, /Cache-Control/);
    assert.match(handler, /private, no-store/);
  }
  assert.doesNotMatch(worker, /https:\/\/drive\.google\.com\/file\/d\//);
});

test("Apps Script exige segredo interno nas ações de leitura de anexos", () => {
  for (const action of [
    "getSponsorshipAttachmentWorker",
    "getLegacySponsorshipAttachmentWorker",
    "getChecklistAttachmentWorker",
    "getRouteGpxWorker"
  ]) {
    const index = codigo.indexOf(`case "${action}"`);
    assert.notEqual(index, -1, `Ação GAS ausente: ${action}`);
    const block = codigo.slice(index, index + 450);
    assert.match(block, /CLOUDFLARE_UPLOAD_SECRET/);
    assert.match(block, /internalSecret/);
  }
});


test("documentos de inscrição: fileId precisa estar vinculado à inscrição do evento", () => {
  const handler = asyncFunctionSource(worker, "obterArquivoDocumentoInscricao");
  assert.match(handler, /validarSessao\(token,\s*env\)/);
  assert.match(handler, /acessoEventoPermitido\(admin,evento,env\)/);
  assert.match(handler, /WHERE d\.object_key=\? AND r\.event_id=\?/);
  assert.match(handler, /getRegistrationFileWorker/);
  assert.match(handler, /numero:vinculo\.registration_number/);
  const pastaGas = functionSource(codigo, "obterPastaInscricaoWorker_");
  assert.match(pastaGas, /numeroInformado\.split\("-"\)\[0\]/);
  assert.match(pastaGas, /Inscrição-" \+ numeroSeguro\.padStart\(3, "0"\)/);
  const gas = functionSource(codigo, "obterAnexoInscricaoWorker_");
  assert.match(gas, /obterPastaInscricaoWorker_\(body\.evento,\s*numero,\s*false\)/);
  assert.match(gas, /candidato\.getId\(\) === fileId/);
  assert.match(gas, /O arquivo não pertence à inscrição informada/);
});


test("despesas: vínculo de comprovante valida fileId na pasta Drive da despesa antes do INSERT", () => {
  const handler = asyncFunctionSource(worker, "vincularAnexoPagamento");
  assert.match(handler, /checkExpenseAttachmentWorker/);
  assert.match(handler, /numero:Number\(pagamento\.expense_number\)/);
  assert.match(handler, /!result\.dados\?\.valid/);
  assert.match(handler, /drive_url\) VALUES \(\?,\?,\?,\?,\?,NULL\)/);
  const gas = functionSource(despesas, "verificarAnexoDespesaWorker_");
  assert.match(gas, /obterPastaEventoModuloRegistro_\(evento,\s*"DESPESAS"/);
  assert.match(gas, /obterArquivoDaPastaRegistro_\(pasta,\s*fileId\)/);
  assert.match(gas, /arquivo\.isTrashed\(\)/);
  const dispatch = codigo.indexOf('case "checkExpenseAttachmentWorker"');
  assert.notEqual(dispatch, -1);
  assert.match(codigo.slice(dispatch, dispatch + 450), /CLOUDFLARE_UPLOAD_SECRET/);
});


test("migration: metadados de anexos bloqueiam exclusão do recebimento e do evento", () => {
  assert.match(migration, /FOREIGN KEY \(receipt_id\) REFERENCES sponsorship_receipts\(id\) ON DELETE RESTRICT/);
  assert.match(migration, /FOREIGN KEY \(event_id\) REFERENCES events\(id\) ON DELETE RESTRICT/);
  assert.doesNotMatch(migration, /ON DELETE CASCADE/);
});

test("despesas: exclusão é bloqueada por vínculos no D1 antes da verificação no Drive", () => {
  const handler = asyncFunctionSource(worker, "excluirDespesaD1");
  assert.match(handler, /FROM expense_payment_attachments a/);
  assert.match(handler, /INNER JOIN expense_payments p ON p\.id=a\.payment_id/);
  assert.match(handler, /WHERE p\.expense_id=\?/);
  assert.match(handler, /quantidadeAnexosD1 > 0/);
  assert.match(handler, /},409\)/);
});

test("inscrições: upload sem vínculo no D1 informa o ID do arquivo preservado", () => {
  const handler = asyncFunctionSource(worker, "gerenciarDocumentoInscricao");
  assert.match(handler, /let arquivoDrivePreservado = null/);
  assert.match(handler, /arquivoDrivePreservado = salvo/);
  assert.match(handler, /fileId:arquivoDrivePreservado\.fileId/);
  assert.match(handler, /arquivoPreservado:true/);
});

test("upload legado de inscrição não retorna URL direta nem assume evento MTB2026", () => {
  const handler = functionSource(codigo, "uploadArquivo_");
  assert.match(handler, /body\.evento \|\| ""/);
  assert.doesNotMatch(handler, /drive\.google\.com/);
  assert.doesNotMatch(handler, /\burl\s*:/);
});


test("patrocínios: novos vínculos legados de Drive/URL não podem ser injetados pelo cliente", () => {
  const handler = asyncFunctionSource(worker, "gerenciarPatrocinios");
  assert.doesNotMatch(handler, /body\.proofFileId|body\.proofFileName|body\.proofUrl/);
  assert.match(handler, /INSERT INTO sponsorship_receipts \(id,event_id,receipt_number,sponsor_name,amount_cents,received_date,payment_method,notes,created_by\)/);
  assert.match(handler, /SELECT id,proof_file_id,proof_url FROM sponsorship_receipts WHERE id=\? AND event_id=\?/);
});


test("Google Drive: pastas duplicadas de evento, módulo ou registro são rejeitadas", () => {
  const helper = functionSource(codigo, "obterPastaEventoModuloRegistro_");
  assert.match(helper, /getFoldersByName\(nome\)/);
  assert.match(helper, /existentes\.hasNext\(\)/);
  assert.match(helper, /pastas duplicadas/);
  assert.match(helper, /modulosPermitidos/);
  assert.match(helper, /A-Z0-9_-/);
});

test("política de preservação: nenhum fluxo revisado envia arquivos à lixeira", () => {
  for (const source of [codigo, despesas]) {
    assert.doesNotMatch(source, /setTrashed\s*\(\s*true\s*\)/);
    assert.doesNotMatch(source, /Drive\.Files\.remove/);
  }
});


test("Worker valida tamanho, MIME, Base64 e assinatura real nos uploads administrativos", () => {
  const helper = functionSource(worker, "validarArquivoUploadBase64");
  assert.match(helper, /5 \* 1024 \* 1024/);
  assert.match(helper, /atob\(conteudo\)/);
  assert.match(helper, /application\/pdf/);
  assert.match(helper, /image\/jpeg/);
  assert.match(helper, /image\/png/);
  assert.match(helper, /image\/webp/);
  assert.match(asyncFunctionSource(worker, "gerenciarDocumentoInscricao"), /validarArquivoUploadBase64\(base64,mimeType/);
  assert.match(asyncFunctionSource(worker, "uploadAnexoDespesaViaDrive"), /validarArquivoUploadBase64\(body\.arquivoBase64,body\.mimeType/);
  assert.match(asyncFunctionSource(worker, "uploadAnexoPatrocinioViaDrive"), /validarArquivoUploadBase64\(arquivoBase64,mimeType/);
});

test("Apps Script repete validação de assinatura com bytes normalizados", () => {
  const helper = functionSource(codigo, "validarAssinaturaArquivo_");
  assert.match(helper, /byteUnsigned/);
  assert.match(helper, /5 \* 1024 \* 1024/);
  assert.match(helper, /application\/pdf/);
  assert.match(helper, /image\/jpeg/);
  assert.match(helper, /image\/png/);
  assert.match(helper, /image\/webp/);
  assert.match(functionSource(codigo, "uploadAnexoInscricaoViaWorker_"), /validarAssinaturaArquivo_\(bytes,mimeType\)/);
  assert.match(functionSource(despesas, "uploadAnexoDespesa_"), /validarAssinaturaArquivo_\(bytes,mimeType\)/);
  assert.match(functionSource(despesas, "uploadAnexoPatrocinio_"), /validarAssinaturaArquivo_\(bytes,mimeType\)/);
  assert.match(functionSource(despesas, "uploadAnexoChecklist_"), /validarAssinaturaArquivo_\(bytes,mimeType\)/);
});

test("checklist mantém a validação de assinatura antes de chamar o Apps Script", () => {
  const handler = asyncFunctionSource(worker, "gerenciarExecucaoChecklist");
  assert.match(handler, /validSignature/);
  assert.match(handler, /O conteúdo do arquivo não corresponde ao formato informado/);
});


test("validador do Worker aceita assinaturas reais e rejeita MIME adulterado", () => {
  const validate = runInNewContext("(" + functionSource(worker, "validarArquivoUploadBase64") + ")", { atob: (value) => Buffer.from(value,"base64").toString("binary") });
  const encode = (bytes) => Buffer.from(bytes).toString("base64");
  const fixtures = [
    ["application/pdf",[0x25,0x50,0x44,0x46,0x2D,0x31]],
    ["image/jpeg",[0xFF,0xD8,0xFF,0xE0]],
    ["image/png",[0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]],
    ["image/webp",[0x52,0x49,0x46,0x46,0x00,0x00,0x00,0x00,0x57,0x45,0x42,0x50]]
  ];
  for (const [mime,bytes] of fixtures) {
    assert.equal(validate(encode(bytes),mime,fixtures.map(x=>x[0])).valido,true,mime);
  }
  assert.equal(validate(encode([0x25,0x50,0x44,0x46,0x2D]),"image/png",fixtures.map(x=>x[0])).valido,false);
  assert.equal(validate("not-base64","application/pdf",fixtures.map(x=>x[0])).valido,false);
  assert.equal(validate(encode([1,2,3]),"application/octet-stream",fixtures.map(x=>x[0])).valido,false);
  const tooLarge = Buffer.alloc(5*1024*1024+1,0x41).toString("base64");
  assert.equal(validate(tooLarge,"application/pdf",fixtures.map(x=>x[0])).valido,false);
});

test("validador Apps Script reconhece bytes assinados e rejeita conteúdo incompatível", () => {
  const validate = runInNewContext("(" + functionSource(codigo, "validarAssinaturaArquivo_") + ")");
  const fixtures = [
    ["application/pdf",[0x25,0x50,0x44,0x46,0x2D]],
    ["image/jpeg",[0xFF,0xD8,0xFF,0xE0]],
    ["image/png",[0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]],
    ["image/webp",[0x52,0x49,0x46,0x46,0x00,0x00,0x00,0x00,0x57,0x45,0x42,0x50]]
  ];
  for (const [mime,unsigned] of fixtures) {
    const signed = unsigned.map(value => value > 127 ? value - 256 : value);
    assert.equal(validate(signed,mime),true,mime);
  }
  assert.throws(() => validate([0x25,0x50,0x44,0x46,0x2D],"image/png"));
  assert.throws(() => validate([],"application/pdf"));
});


test("upload legado do painel também valida MIME, tamanho e assinatura antes de gravar no Drive", () => {
  const legacy = functionSource(codigo, "uploadArquivo_");
  assert.match(legacy, /validarAssinaturaArquivo_\(bytes,mimeType\)/);
  assert.match(legacy, /application\/pdf/);
  assert.match(legacy, /image\/webp/);
  assert.doesNotMatch(legacy, /evento \|\| ['"]MTB2026['"]/);
});


test("Apps Script rejeita extensão incompatível com o MIME validado", () => {
  const validate = runInNewContext("(" + functionSource(codigo, "validarExtensaoMimeArquivo_") + ")");
  assert.equal(validate("comprovante.PDF","application/pdf"),true);
  assert.equal(validate("foto.jpeg","image/jpeg"),true);
  assert.equal(validate("imagem.webp","image/webp"),true);
  assert.equal(validate("arquivo-sem-extensao","application/pdf"),true);
  assert.throws(() => validate("arquivo.exe","application/pdf"));
  assert.throws(() => validate("imagem.png","image/jpeg"));
  for (const name of ["uploadAnexoInscricaoViaWorker_","uploadArquivo_"]) {
    assert.match(functionSource(codigo,name),/validarExtensaoMimeArquivo_\(nomeOriginal,mimeType\)/);
  }
  for (const name of ["uploadAnexoDespesa_","uploadAnexoPatrocinio_","uploadAnexoChecklist_"]) {
    assert.match(functionSource(despesas,name),/validarExtensaoMimeArquivo_\(nomeOriginal,mimeType\)/);
  }
});


test("documentos enviados na inscrição pública são validados novamente no Apps Script", () => {
  const handler = functionSource(codigo, "validarESalvarDocumentosPublicos_");
  assert.match(handler, /mimePermitidos/);
  assert.match(handler, /validarAssinaturaArquivo_\(bytes,doc\.mimeType\)/);
  assert.match(handler, /validarExtensaoMimeArquivo_\(doc\.nomeOriginal,doc\.mimeType\)/);
  assert.match(handler, /folder\.createFile\(blob\)/);
});


test("GPX é revalidado no Apps Script e rejeita declarações de entidade XML", () => {
  const upload = functionSource(codigo, "uploadRouteGpxWorker_");
  assert.match(upload, /getDataAsString\("UTF-8"\)/);
  assert.match(upload, /<!DOCTYPE\|<!ENTITY/);
  assert.match(upload, /gpx\\b/i);
  assert.match(upload, /pasta\.createFile\(blob\)/);
});


test("Apps Script: raiz do Drive é obrigatória por ambiente e QA só aceita a pasta isolada", () => {
  const resolver = functionSource(codigo, "obterRaizDriveConfigurada_");
  assert.match(resolver, /getProperty\("APP_ENV"\)/);
  assert.match(resolver, /getProperty\("DRIVE_ROOT_FOLDER_ID"\)/);
  assert.match(resolver, /ambiente !== "PRODUCAO" && ambiente !== "QA"/);
  assert.match(resolver, /ambiente === "QA" && nomeRaiz !== "ITMR-QA-ANEXOS"/);
  assert.doesNotMatch(codigo, /const DRIVE_ROOT_FOLDER_ID\s*=/);
  assert.doesNotMatch(codigo, /DriveApp\.getFolderById\(DRIVE_ROOT_FOLDER_ID\)/);
  assert.match(codigo, /obterRaizDriveConfigurada_\(\)/);
  assert.match(despesas, /obterRaizDriveConfigurada_\(\)/);
});


test("Apps Script: resolvedor da raiz bloqueia ambiente inválido, raiz ausente e QA apontando para pasta errada", () => {
  const resolver = functionSource(codigo, "obterRaizDriveConfigurada_");
  const execute = (properties, folderName = "ITMR-QA-ANEXOS") => {
    let requestedId = null;
    const context = {
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (key) => properties[key] ?? null
        })
      },
      DriveApp: {
        getFolderById: (id) => {
          requestedId = id;
          return { getName: () => folderName };
        }
      }
    };
    const fn = runInNewContext(resolver + "; obterRaizDriveConfigurada_", context);
    return { value: fn(), requestedId };
  };

  assert.throws(() => execute({ APP_ENV: "STAGING", DRIVE_ROOT_FOLDER_ID: "qa-id" }), /Ambiente do Apps Script não configurado/);
  assert.throws(() => execute({ APP_ENV: "QA" }), /Raiz do Google Drive não configurada/);
  assert.throws(() => execute({ APP_ENV: "QA", DRIVE_ROOT_FOLDER_ID: "prod-id" }, "RAIZ-PRODUCAO"), /só pode utilizar a pasta raiz ITMR-QA-ANEXOS/);
  assert.throws(() => execute({ APP_ENV: "PRODUCAO", DRIVE_ROOT_FOLDER_ID: "qa-id" }, "ITMR-QA-ANEXOS"), /PRODUCAO não pode utilizar a pasta raiz exclusiva de QA/);
  const qa = execute({ APP_ENV: "QA", DRIVE_ROOT_FOLDER_ID: "qa-id" });
  assert.equal(qa.requestedId, "qa-id");
  assert.equal(qa.value.getName(), "ITMR-QA-ANEXOS");
  const production = execute({ APP_ENV: "PRODUCAO", DRIVE_ROOT_FOLDER_ID: "prod-id" }, "RAIZ-PRODUCAO");
  assert.equal(production.requestedId, "prod-id");
  assert.equal(production.value.getName(), "RAIZ-PRODUCAO");
});


test("Apps Script: falha ao listar anexos de inscrição é propagada, não convertida em lista vazia", () => {
  const listar = functionSource(codigo, "listarArquivosDrive_");
  assert.match(listar, /Não foi possível listar os anexos da inscrição/);
  assert.match(listar, /throw new Error\(/);
  assert.doesNotMatch(listar, /return \[\]\s*;\s*\}\s*\}$/);
});


test("Apps Script: pré-validação do Drive é somente leitura e retorna o ambiente e a raiz", () => {
  const resolver = functionSource(codigo, "obterRaizDriveConfigurada_");
  const preflight = functionSource(codigo, "validarConfiguracaoDrive_");
  const properties = { APP_ENV: "QA", DRIVE_ROOT_FOLDER_ID: "qa-id" };
  let folderLookupCount = 0;
  const context = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => properties[key] ?? null
      })
    },
    DriveApp: {
      getFolderById: (id) => {
        folderLookupCount++;
        assert.equal(id, "qa-id");
        return { getName: () => "ITMR-QA-ANEXOS" };
      }
    }
  };
  const result = runInNewContext(
    resolver + ";" + preflight + "; validarConfiguracaoDrive_",
    context
  )();
  assert.equal(result.valido, true);
  assert.equal(result.ambiente, "QA");
  assert.equal(result.nomeRaiz, "ITMR-QA-ANEXOS");
  assert.equal(folderLookupCount, 1);
  assert.match(result.mensagem, /Nenhum arquivo ou pasta foi alterado/);
});

test("todos os uploads novos no Apps Script aplicam política privada sem silenciar falhas", () => {
  const helper = functionSource(codigo, "garantirArquivoPrivadoDrive_");
  assert.match(helper, /DriveApp\.Access\.PRIVATE/);
  assert.match(helper, /DriveApp\.Permission\.VIEW/);
  assert.match(helper, /Logger\.log/);
  assert.match(helper, /throw new Error/);
  for (const source of [codigo, despesas]) {
    const lines = source.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (/\.createFile\(/.test(lines[i])) {
        const context = lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 5)).join("\n");
        assert.match(context, /garantirArquivoPrivadoDrive_/,
          "Upload sem política privada próximo à linha " + (i + 1));
      }
    }
  }
  const batch = functionSource(codigo, "validarESalvarDocumentosPublicos_");
  assert.doesNotMatch(batch, /catch\s*\(e\)\s*\{\s*\}/);
});

test("listagem de anexos legados não altera permissões no Google Drive", () => {
  const listar = functionSource(codigo, "listarArquivosDrive_");
  assert.doesNotMatch(listar, /garantirArquivoPrivadoDrive_/);
  assert.doesNotMatch(listar, /setSharing\(/);
  assert.match(listar, /Listagem não altera permissões/);
});

test("Apps Script: visualização legada não aceita mais token na URL fora do Worker", () => {
  const handler = functionSource(codigo, "doGet");
  assert.match(handler, /action === 'arquivo'/);
  assert.match(handler, /visualização direta foi desativada/i);
  assert.doesNotMatch(handler, /visualizarArquivoDrive_\(/);
  const listar = functionSource(codigo, "listarArquivosDrive_");
  assert.doesNotMatch(listar, /gerarUrlArquivo_\(/);
  assert.match(listar, /const url = ''/);
});


test("remoção e substituição de GPX apenas desvinculam o arquivo anterior", () => {
  const handler = asyncFunctionSource(worker, "gerenciarArquivoGpxPercurso");
  assert.match(handler, /GPX desvinculado do percurso\. O arquivo original foi preservado no Google Drive/);
  assert.match(handler, /UPDATE routes SET gpx_object_key=NULL,gpx_file_name=NULL/);
  assert.match(handler, /A versão anterior permanece na pasta do percurso/);
  assert.doesNotMatch(handler, /setTrashed\(|moveTo\(|DriveApp\.getFileById\(/);
});

test("exclusão de recebimento de patrocínio é bloqueada quando há anexos novos ou legados", () => {
  const handler = asyncFunctionSource(worker, "gerenciarPatrocinios");
  const action = handler.slice(handler.indexOf('if (body.action === "excluirPatrocinio")'));
  assert.match(action, /sponsorship_receipt_attachments WHERE receipt_id=\? AND event_id=\?/);
  assert.match(action, /proof_file_id/);
  assert.match(action, /proof_url/);
  assert.match(action, /quantidadeAnexos > 0/);
  assert.match(action, /},409\)/);
});

test("arquivamento de checklist preserva registros e anexos vinculados", () => {
  const handler = asyncFunctionSource(worker, "gerenciarChecklists");
  assert.match(handler, /UPDATE checklists SET status=/);
  assert.match(handler, /status === "archived"/);
  assert.doesNotMatch(handler, /DELETE FROM checklist_attachments/);
  assert.doesNotMatch(handler, /DELETE FROM checklist_items/);
});

test("rotas de anexos não removem fisicamente arquivos do Google Drive", () => {
  for (const source of [worker, codigo, despesas]) {
    assert.doesNotMatch(source, /\.setTrashed\s*\(/);
    assert.doesNotMatch(source, /\.moveTo\s*\(/);
    assert.doesNotMatch(source, /DriveApp\.getFileById\s*\([^)]*\)\.setTrashed/);
  }
});


test("uploads no Drive: timeout ou resposta inválida são tratados como resultado indeterminado, sem retry automático", () => {
  const expense = asyncFunctionSource(worker, "uploadAnexoDespesaViaDrive");
  assert.match(expense, /if \(!upstream\.ok \|\| !result\.sucesso\) throw new Error/);
  assert.match(expense, /uploadDriveIndeterminado:true/);
  assert.match(expense, /conferirPastaAntesDeReenviar:\s*true/);
  assert.match(expense, /Confira a pasta desta despesa antes de tentar novamente/);

  const sponsorship = asyncFunctionSource(worker, "uploadAnexoPatrocinioViaDrive");
  assert.match(sponsorship, /!upstream\.ok \|\| !result\.sucesso \|\| !result\.dados\?\.fileId\) throw new Error/);
  assert.match(sponsorship, /resultado do upload é indeterminado/);
  assert.match(sponsorship, /uploadDriveIndeterminado:true/);
  assert.match(sponsorship, /conferirPastaAntesDeReenviar:\s*true/);

  const checklist = asyncFunctionSource(worker, "gerenciarExecucaoChecklist");
  assert.match(checklist, /!upstream\.ok \|\| !result\.sucesso \|\| !result\.dados\?\.fileId\) throw new Error/);
  assert.match(checklist, /resultado do upload é indeterminado/);
  assert.match(checklist, /uploadDriveIndeterminado:true/);
  assert.match(checklist, /conferirPastaAntesDeReenviar:\s*true/);

  const gpx = asyncFunctionSource(worker, "gerenciarArquivoGpxPercurso");
  assert.match(gpx, /tentativaUploadGpx = true/);
  assert.match(gpx, /uploadDriveIndeterminado/);
  assert.match(gpx, /conferirPastaAntesDeReenviar:\s*true/);
});

test("inscrições: falha de comunicação durante upload é diferenciada de falha de vínculo com fileId conhecido", () => {
  const publicRegistration = asyncFunctionSource(worker, "cadastrarInscricaoD1");
  assert.match(publicRegistration, /uploadDriveEmAndamento/);
  assert.match(publicRegistration, /uploadDriveIndeterminado/);
  assert.match(publicRegistration, /arquivosDrivePreservados/);
  assert.match(publicRegistration, /conferirPastaAntesDeReenviar:\s*true/);

  const adminRegistration = asyncFunctionSource(worker, "gerenciarDocumentoInscricao");
  assert.match(adminRegistration, /uploadDriveIniciado/);
  assert.match(adminRegistration, /arquivoDrivePreservado/);
  assert.match(adminRegistration, /conferirPastaAntesDeReenviar:\s*true/);
});


test("inscrição em dupla: conclusão do Atleta 2 registra IDs de uploads parciais e sinaliza timeout", () => {
  const handler = asyncFunctionSource(worker, "completarCadastroAtletaDuplaPublico");
  assert.match(handler, /arquivosDriveCriados/);
  assert.match(handler, /uploadDriveEmAndamento/);
  assert.match(handler, /numeroInscricao/);
  assert.match(handler, /fileId: salvo\.fileId/);
  assert.match(handler, /uploadDriveIndeterminado/);
  assert.match(handler, /conferirPastaAntesDeReenviar:\s*true/);
});


test("reconciliação de inscrição: lista somente arquivos ativos no Drive e não apaga metadados D1", () => {
  const gasList = functionSource(codigo, "listarAnexosInscricaoWorker_");
  assert.match(gasList, /file\.isTrashed\(\)/);

  const sync = asyncFunctionSource(worker, "sincronizarDocumentosInscricaoDrive");
  assert.match(sync, /fileIdsAtivos\.add\(fileId\)/);
  assert.match(sync, /return fileIdsAtivos/);
  assert.match(sync, /INSERT INTO registration_documents/);
  assert.doesNotMatch(sync, /DELETE FROM registration_documents/);

  const handler = asyncFunctionSource(worker, "gerenciarDocumentoInscricao");
  assert.match(handler, /const fileIdsAtivos = await sincronizarDocumentosInscricaoDrive/);
  assert.match(handler, /fileIdsAtivos\.has\(String\(d\.object_key\)\.slice\(6\)\)/);
});

test("consistência dos vínculos: downloads de cada módulo conferem o arquivo na pasta específica do registro", () => {
  const expense = asyncFunctionSource(worker, "obterArquivoAnexoDespesa");
  assert.match(expense, /WHERE a\.drive_file_id=\? AND e\.event_id=\?/);
  assert.match(expense, /numero:vinculo\.expense_number/);
  assert.match(functionSource(despesas, "obterAnexoDespesaWorker_"), /obterPastaEventoModuloRegistro_\(evento,\s*"DESPESAS"/);

  const sponsorship = asyncFunctionSource(worker, "obterArquivoComprovantePatrocinio");
  assert.match(sponsorship, /sponsorship_receipt_attachments/);
  assert.match(sponsorship, /r\.event_id=\?/);
  assert.match(functionSource(despesas, "obterAnexoPatrocinioWorker_"), /obterPastaEventoModuloRegistro_\(evento,\s*"PATROCINIOS"/);

  const checklist = asyncFunctionSource(worker, "obterAnexoChecklist");
  assert.match(checklist, /i\.checklist_id=a\.checklist_id/);
  assert.match(checklist, /c\.event_id=a\.event_id/);
  assert.match(functionSource(despesas, "obterAnexoChecklistWorker_"), /obterPastaEventoModuloRegistro_\(evento,\s*"CHECKLIST"/);

  const gpx = asyncFunctionSource(worker, "baixarGpxPercurso");
  assert.match(gpx, /r\.id=\? AND r\.event_id=\?/);
  assert.match(gpx, /routeId\}\)/);
  assert.match(functionSource(despesas, "obterArquivoGpxPercursoWorker_"), /obterPastaEventoModuloRegistro_\(evento,\s*"PERCURSO"/);
});
