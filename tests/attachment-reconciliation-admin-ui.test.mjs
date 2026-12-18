import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
const js = readFileSync("js/main-v62.js", "utf8");
const worker = readFileSync("cloudflare/worker.js", "utf8");

test("painel oferece tela de integridade vinculada ao evento selecionado", () => {
  assert.match(html, /data-page="anexos"/);
  assert.match(html, /id="anexos"/);
  assert.match(html, /id="runAttachmentReconciliation"/);
  assert.match(js, /anexos:\s*\["SISTEMA", "Integridade dos anexos"\]/);
  assert.match(js, /limparRelatorioReconciliaAnexos_\(\)/);
});

test("painel envia sessão e evento selecionado para rota autenticada", () => {
  assert.match(js, /\/admin\/attachments\/reconcile/);
  assert.match(js, /apiPost\("reconciliarAnexos", \{token:session\.token,evento:EVENTO_ATUAL\}\)/);
  const routeStart = worker.indexOf('url.pathname === "/admin/attachments/reconcile"');
  assert.notEqual(routeStart, -1);
  const routeEnd = worker.indexOf('if (url.pathname === "/admin/checklists"', routeStart);
  const route = worker.slice(routeStart, routeEnd);
  assert.match(route, /validarSessao\(body\.token,env\)/);
  assert.match(route, /acessoEventoPermitido\(admin,evento,env\)/);
});

test("interface só aceita relatório explicitamente marcado como somente leitura", () => {
  assert.match(js, /report\?\.readOnly !== true \|\| report\?\.repairPerformed !== false/);
  assert.match(js, /Nenhum reparo, movimentação ou exclusão foi executado/);
  assert.match(js, /item\.status \|\| item\.code \|\| item\.type/);
  assert.doesNotMatch(js, /setTrashed\s*\(|\.moveTo\s*\(/);
});
