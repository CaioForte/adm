import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file) => readFileSync(resolve(process.cwd(), file), "utf8");
const worker = read("cloudflare/worker.js");
const codigo = read("backend/Codigo.gs");
const despesas = read("backend/Despesas.gs");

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
