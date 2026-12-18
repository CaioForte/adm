import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reconcileAttachmentsForProduction } from "../cloudflare/attachment-reconciliation-qa.js";
import { getAttachmentReconciliationQueries, getAttachmentReconciliationSchemaRequirements } from "../cloudflare/attachment-reconciliation-d1.js";

function dbWithEmptyRows() {
  const queries = getAttachmentReconciliationQueries();
  const schema = getAttachmentReconciliationSchemaRequirements();
  return { prepare(sql) {
    if (sql.startsWith("PRAGMA table_info(")) {
      const match = /^PRAGMA table_info\(([a-z_]+)\)$/.exec(sql);
      const table = match?.[1];
      return { async all() { return { results:(schema[table] || []).map(name => ({name})) }; } };
    }
    assert.ok(Object.values(queries).includes(sql));
    return { bind() { return this; }, async all() { return { results:[] }; } };
  }};
}
function gasResponse(data,status=200) {
  return { ok:status>=200&&status<300, async text() { return JSON.stringify({sucesso:true,dados:data}); } };
}
const event = "MTB2026";
const modules = Object.fromEntries(["INSCRICOES","DESPESAS","PATROCINIOS","PERCURSO","CHECKLIST"].map(x=>[x,{complete:false,reason:"Pasta do evento ausente."}]));
const driveEmpty = {eventId:event,source:"DRIVE_PRODUCAO",readOnly:true,complete:false,modules,driveFiles:[],anomalies:[]};
const env = () => ({APP_ENV:"PRODUCAO",ATTACHMENT_RECONCILIATION_ENABLED:"true",DB:dbWithEmptyRows(),GAS_UPLOAD_SECRET:"production-secret",GAS_WEBAPP_URL:"https://script.google.com/macros/s/production-deployment/exec"});

test("orquestra D1 e GAS PRODUCAO e retorna relatório somente leitura",async()=>{
  const config=env(); let request;
  const report=await reconcileAttachmentsForProduction(config,event,async(url,options)=>{request={url,options};return gasResponse(driveEmpty);});
  assert.equal(report.complete,true);
  assert.equal(report.source,"D1+DRIVE_PRODUCAO");
  assert.equal(report.repairPerformed,false);
  assert.equal(request.url,config.GAS_WEBAPP_URL);
  const payload=JSON.parse(request.options.body);
  assert.equal(payload.action,"reconcileAttachmentInventoryWorker");
  assert.equal(payload.evento,event);
  assert.equal(payload.internalSecret,"production-secret");
});

test("bloqueia ambiente que não seja PRODUCAO ou feature flag ausente",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),APP_ENV:"PRODUCAO"},event),/somente no Worker PRODUCAO/);
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),ATTACHMENT_RECONCILIATION_ENABLED:"false"},event),/somente no Worker PRODUCAO/);
});

test("rejeita URL de Apps Script que não seja Web App HTTPS",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),GAS_WEBAPP_URL:"https://example.com/exec"},event),/Web App do Apps Script/);
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),GAS_WEBAPP_URL:"http://script.google.com/macros/s/id/exec"},event),/Web App do Apps Script/);
});

test("falha sem Binding D1 PRODUCAO, segredo ou URL",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),DB:null},event),/Binding Binding D1 PRODUCAO/);
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),GAS_UPLOAD_SECRET:""},event),/Segredo/);
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),GAS_WEBAPP_URL:""},event),/URL do Apps Script/);
});

test("não declara sucesso quando GAS responde inválido ou com falha",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForProduction(env(),event,async()=>({ok:true,async text(){return "not-json";}})),/resposta inválida/);
  await assert.rejects(()=>reconcileAttachmentsForProduction(env(),event,async()=>({ok:false,async text(){return JSON.stringify({sucesso:false,mensagem:"APP_ENV não é PRODUCAO"});}})),/APP_ENV não é PRODUCAO/);
});

test("não chama GAS quando a coleta D1 falha",async()=>{
  let called=false;
  const badDb={prepare(){throw new Error("D1 schema mismatch");}};
  await assert.rejects(()=>reconcileAttachmentsForProduction({...env(),DB:badDb},event,async()=>{called=true;return gasResponse(driveEmpty);}),/D1 schema mismatch/);
  assert.equal(called,false);
});

test("rota Worker só funciona em PRODUCAO e exige sessão e acesso ao evento",()=>{
  const worker=readFileSync("cloudflare/worker.js","utf8");
  const start=worker.indexOf('url.pathname === "/admin/attachments/reconcile"');
  assert.notEqual(start,-1);
  const end=worker.indexOf('if (url.pathname === "/admin/checklists"',start);
  const route=worker.slice(start,end);
  const productionGate=route.indexOf('env.APP_ENV !== "PRODUCAO"');
  const session=route.indexOf("validarSessao(body.token,env)");
  const eventAccess=route.indexOf("acessoEventoPermitido(admin,evento,env)");
  const call=route.indexOf("reconcileAttachmentsForProduction(env,evento)");
  assert.ok(productionGate>=0 && session>productionGate && eventAccess>session && call>eventAccess);
  assert.match(route,/ATTACHMENT_RECONCILIATION_ENABLED/);
});

test("CORS do Worker permite origem PRODUCAO configurada sem alterar a lista padrão",()=>{
  const worker=readFileSync("cloudflare/worker.js","utf8");
  assert.match(worker,/env\.CORS_ALLOWED_ORIGINS/);
  assert.match(worker,/configuredOrigins\.length \? new Set\(configuredOrigins\) : ALLOWED_ORIGINS/);
});
