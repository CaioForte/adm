import test from "node:test";
import assert from "node:assert/strict";
import { collectD1AttachmentInventory, getAttachmentReconciliationQueries, getAttachmentReconciliationSchemaRequirements, validateAttachmentReconciliationSchema } from "../cloudflare/attachment-reconciliation-d1.js";

function fakeDb(rowsByQuery = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      calls.push({ sql, bound: null });
      const call = calls[calls.length - 1];
      return {
        bind(...values) { call.bound = values; return this; },
        async all() {
          if (rowsByQuery[sql] instanceof Error) throw rowsByQuery[sql];
          return { results: rowsByQuery[sql] || [] };
        }
      };
    }
  };
}

test("consulta catálogo possui somente SELECT e cobre os cinco módulos", () => {
  const queries = getAttachmentReconciliationQueries();
  assert.deepEqual(Object.keys(queries), ["registrations","expenses","sponsorships","routes","checklist"]);
  for (const [module, sql] of Object.entries(queries)) {
    assert.match(sql, /^\s*SELECT/i, module);
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|CREATE)\b/i, module);
    assert.doesNotMatch(sql, /;\s*\S/, module);
  }
});

test("coletor vincula todas as consultas ao evento e retorna inventário completo", async () => {
  const db = fakeDb();
  const result = await collectD1AttachmentInventory(db, "mtb2026");
  assert.equal(result.eventId, "MTB2026");
  assert.equal(result.complete, true);
  assert.equal(result.readOnly, true);
  assert.equal(result.completedModules.length, 5);
  assert.equal(db.calls.length, 5);
  assert.ok(db.calls.every(call => call.bound?.every(value => value === "MTB2026")));
});

test("coletor normaliza registros de todos os módulos", async () => {
  const queries = getAttachmentReconciliationQueries();
  const rowsByQuery = {};
  for (const sql of Object.values(queries)) rowsByQuery[sql] = [];
  rowsByQuery[queries.registrations] = [
    {eventId:"MTB2026",module:"INSCRICOES",recordId:"Inscrição-001",fileId:"doc-1",fileName:"RG.pdf",linkCount:2,registrationCount:2},
    {eventId:"MTB2026",module:"INSCRICOES",recordId:"Inscrição-002",fileId:"doc-2",fileName:"CPF.pdf",linkCount:2,registrationCount:1}
  ];
  rowsByQuery[queries.sponsorships] = [{eventId:"MTB2026",module:"PATROCINIOS",recordId:"Patrocínio-002",fileId:"proof-2",fileName:"recibo.pdf"}];
  const result = await collectD1AttachmentInventory(fakeDb(rowsByQuery), "MTB2026");
  assert.equal(result.links.length, 3);
  assert.equal(result.links[0].fileId, "doc-1");
  assert.equal(result.links[0].duplicateLink, false);
  assert.equal(result.links[1].fileId, "doc-2");
  assert.equal(result.links[1].duplicateLink, true);
  assert.equal(result.links[2].recordId, "Patrocínio-002");
});

test("falha em qualquer consulta interrompe a coleta sem declarar inventário completo", async () => {
  const queries = getAttachmentReconciliationQueries();
  const rowsByQuery = {};
  for (const sql of Object.values(queries)) rowsByQuery[sql] = [];
  rowsByQuery[queries.checklist] = new Error("permission denied");
  await assert.rejects(() => collectD1AttachmentInventory(fakeDb(rowsByQuery), "MTB2026"), /permission denied/);
});

test("rejeita evento inválido e conexão sem prepare", async () => {
  await assert.rejects(() => collectD1AttachmentInventory(fakeDb(), ""), /eventId inválido/);
  await assert.rejects(() => collectD1AttachmentInventory({}, "MTB2026"), /Conexão D1 inválida/);
});

test("rejeita linhas sem fileId para evitar inventário parcial silencioso", async () => {
  const queries = getAttachmentReconciliationQueries();
  const rowsByQuery = {};
  for (const sql of Object.values(queries)) rowsByQuery[sql] = [];
  rowsByQuery[queries.routes] = [{eventId:"MTB2026",module:"PERCURSO",recordId:"Percurso-x",fileId:""}];
  await assert.rejects(() => collectD1AttachmentInventory(fakeDb(rowsByQuery), "MTB2026"), /fileId vazio/);
});

test("schema validator confirma tabelas e colunas exigidas em modo somente leitura", async () => {
  const schema = getAttachmentReconciliationSchemaRequirements();
  const db = { prepare(sql) {
    assert.match(sql, /^PRAGMA table_info\([a-z_]+\)$/);
    const table = sql.match(/^PRAGMA table_info\(([a-z_]+)\)$/)[1];
    return { async all() { return { results:(schema[table] || []).map(name => ({name})) }; } };
  }};
  const result = await validateAttachmentReconciliationSchema(db);
  assert.equal(result.valid, true);
  assert.equal(result.readOnly, true);
  assert.equal(result.tables, 11);
});

test("schema validator rejeita tabela ou coluna ausente antes da coleta", async () => {
  const db = { prepare(sql) {
    const table = sql.match(/^PRAGMA table_info\(([a-z_]+)\)$/)[1];
    return { async all() {
      if (table === "expense_payment_attachments") return {results:[{name:"payment_id"},{name:"drive_file_id"}]};
      return {results:[]};
    }};
  }};
  await assert.rejects(() => validateAttachmentReconciliationSchema(db), /Schema D1 incompatível/);
});
