import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reconcileAttachmentsForQA } from "../cloudflare/attachment-reconciliation-qa.js";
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
const event = "QA_MTB_2026";
const modules = Object.fromEntries(["INSCRICOES","DESPESAS","PATROCINIOS","PERCURSO","CHECKLIST"].map(x=>[x,{complete:false,reason:"Pasta do evento ausente."}]));
const driveEmpty = {eventId:event,source:"DRIVE_QA",readOnly:true,complete:false,modules,driveFiles:[],anomalies:[]};
const env = () => ({APP_ENV:"QA",QA_ATTACHMENT_RECONCILIATION_ENABLED:"true",DB:dbWithEmptyRows(),GAS_UPLOAD_SECRET:"qa-secret",GAS_WEBAPP_URL:"https://script.google.com/macros/s/qa-deployment/exec"});

test("orquestra D1 e GAS QA e retorna relatório somente leitura",async()=>{
  const config=env(); let request;
  const report=await reconcileAttachmentsForQA(config,event,async(url,options)=>{request={url,options};return gasResponse(driveEmpty);});
  assert.equal(report.complete,true);
  assert.equal(report.source,"D1+DRIVE_QA");
  assert.equal(report.repairPerformed,false);
  assert.equal(request.url,config.GAS_WEBAPP_URL);
  const payload=JSON.parse(request.options.body);
  assert.equal(payload.action,"reconcileAttachmentInventoryQAWorker");
  assert.equal(payload.evento,event);
  assert.equal(payload.internalSecret,"qa-secret");
});

test("bloqueia ambiente que não seja QA ou feature flag ausente",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),APP_ENV:"PRODUCAO"},event),/somente no Worker QA/);
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),QA_ATTACHMENT_RECONCILIATION_ENABLED:"false"},event),/somente no Worker QA/);
});

test("rejeita URL de Apps Script que não seja Web App HTTPS",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),GAS_WEBAPP_URL:"https://example.com/exec"},event),/Web App do Apps Script/);
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),GAS_WEBAPP_URL:"http://script.google.com/macros/s/id/exec"},event),/Web App do Apps Script/);
});

test("falha sem D1 QA, segredo ou URL",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),DB:null},event),/Binding D1 QA/);
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),GAS_UPLOAD_SECRET:""},event),/Segredo/);
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),GAS_WEBAPP_URL:""},event),/URL do Apps Script/);
});

test("não declara sucesso quando GAS responde inválido ou com falha",async()=>{
  await assert.rejects(()=>reconcileAttachmentsForQA(env(),event,async()=>({ok:true,async text(){return "not-json";}})),/resposta inválida/);
  await assert.rejects(()=>reconcileAttachmentsForQA(env(),event,async()=>({ok:false,async text(){return JSON.stringify({sucesso:false,mensagem:"APP_ENV não é QA"});}})),/APP_ENV não é QA/);
});

test("não chama GAS quando a coleta D1 falha",async()=>{
  let called=false;
  const badDb={prepare(){throw new Error("D1 schema mismatch");}};
  await assert.rejects(()=>reconcileAttachmentsForQA({...env(),DB:badDb},event,async()=>{called=true;return gasResponse(driveEmpty);}),/D1 schema mismatch/);
  assert.equal(called,false);
});

test("rota Worker só funciona em QA e exige sessão e acesso ao evento",()=>{
  const worker=readFileSync("cloudflare/worker.js","utf8");
  const start=worker.indexOf('url.pathname === "/admin/attachments/reconcile"');
  assert.notEqual(start,-1);
  const end=worker.indexOf('if (url.pathname === "/admin/checklists"',start);
  const route=worker.slice(start,end);
  const qaGate=route.indexOf('env.APP_ENV !== "QA"');
  const session=route.indexOf("validarSessao(body.token,env)");
  const eventAccess=route.indexOf("acessoEventoPermitido(admin,evento,env)");
  const call=route.indexOf("reconcileAttachmentsForQA(env,evento)");
  assert.ok(qaGate>=0 && session>qaGate && eventAccess>session && call>eventAccess);
  assert.match(route,/QA_ATTACHMENT_RECONCILIATION_ENABLED/);
});

test("CORS do Worker permite origem QA configurada sem alterar a lista padrão",()=>{
  const worker=readFileSync("cloudflare/worker.js","utf8");
  assert.match(worker,/env\.CORS_ALLOWED_ORIGINS/);
  assert.match(worker,/configuredOrigins\.length \? new Set\(configuredOrigins\) : ALLOWED_ORIGINS/);
});
