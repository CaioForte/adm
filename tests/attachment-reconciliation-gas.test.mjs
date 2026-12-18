import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("backend/Codigo.gs", "utf8");
const start = source.indexOf("function reconciliarInventarioAnexosQAWorker_(");
assert.notEqual(start, -1);
const next = source.indexOf("\nfunction ", start + 1);
const collector = source.slice(start, next === -1 ? undefined : next);

test("coletor Drive exige QA antes de acessar a raiz configurada", () => {
  const qa = collector.indexOf('if (ambiente !== "QA")');
  const root = collector.indexOf("obterRaizDriveConfigurada_()");
  assert.ok(qa >= 0 && root > qa);
});

test("coletor Drive só lista estrutura esperada e nunca altera arquivos", () => {
  for (const moduleName of ["INSCRICOES","DESPESAS","PATROCINIOS","PERCURSO","CHECKLIST"]) {
    assert.match(collector, new RegExp(moduleName + ":"));
  }
  assert.match(collector, /getFoldersByName/);
  assert.match(collector, /getFolders\(\)/);
  assert.match(collector, /getFiles\(\)/);
  assert.match(collector, /file\.isTrashed\(\)/);
  assert.doesNotMatch(collector, /createFile|createFolder|setTrashed|moveTo|setSharing|Drive\.Files\.remove/);
});

test("coletor Drive falha fechado em duplicatas e limites de inventário", () => {
  assert.match(collector, /Pastas duplicadas/);
  assert.match(collector, /MAX_FOLDERS/);
  assert.match(collector, /MAX_FILES/);
  assert.match(collector, /Limite de arquivos excedido/);
  assert.match(collector, /Limite de pastas excedido/);
});

test("ação GAS do inventário exige segredo interno", () => {
  const index = source.indexOf('case "reconcileAttachmentInventoryQAWorker"');
  assert.notEqual(index, -1);
  const dispatch = source.slice(index, index + 500);
  assert.match(dispatch, /CLOUDFLARE_UPLOAD_SECRET/);
  assert.match(dispatch, /internalSecret/);
  assert.match(dispatch, /reconciliarInventarioAnexosQAWorker_/);
});
