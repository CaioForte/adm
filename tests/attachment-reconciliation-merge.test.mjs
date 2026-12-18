import test from "node:test";
import assert from "node:assert/strict";
import { mergeAttachmentInventories } from "../cloudflare/attachment-reconciliation-merge.js";

const modules = ["INSCRICOES","DESPESAS","PATROCINIOS","PERCURSO","CHECKLIST"];
const d1 = (links=[]) => ({eventId:"MTB2026",source:"D1",readOnly:true,complete:true,links});
const drive = (overrides={}) => ({
  eventId:"MTB2026",source:"DRIVE_PRODUCAO",readOnly:true,complete:true,
  modules:Object.fromEntries(modules.map(m=>[m,{complete:true}])),
  driveFiles:[],anomalies:[],...overrides
});
const link = (overrides={}) => ({
  eventId:"MTB2026",module:"INSCRICOES",recordId:"Inscrição-001",fileId:"file-1",...overrides
});

test("combina inventários completos e preserva anomalias observadas no Drive",()=>{
  const result=mergeAttachmentInventories(d1([link()]),drive({driveFiles:[link()],anomalies:[{status:"FILES_OUTSIDE_RECORD_FOLDER"}]}),"mtb2026");
  assert.equal(result.complete,true);
  assert.equal(result.items[0].status,"OK");
  assert.equal(result.driveAnomalies.length,1);
  assert.equal(result.repairPerformed,false);
});

test("aceita pasta de módulo ausente somente quando D1 não possui links para ele",()=>{
  const statuses=Object.fromEntries(modules.map(m=>[m,{complete:true}]));
  statuses.PERCURSO={complete:false,reason:"Pasta do módulo ausente."};
  const result=mergeAttachmentInventories(d1(),drive({complete:false,modules:statuses}),"MTB2026");
  assert.deepEqual(result.missingEmptyModules,["PERCURSO"]);
});

test("rejeita pasta ausente quando D1 possui anexos no módulo",()=>{
  const statuses=Object.fromEntries(modules.map(m=>[m,{complete:true}]));
  statuses.PERCURSO={complete:false,reason:"Pasta do módulo ausente."};
  assert.throws(()=>mergeAttachmentInventories(d1([link({module:"PERCURSO",recordId:"Percurso-7"})]),drive({complete:false,modules:statuses}),"MTB2026"),/incompleto no módulo PERCURSO/);
});

test("rejeita falha de inventário que não seja pasta ausente",()=>{
  const statuses=Object.fromEntries(modules.map(m=>[m,{complete:true}]));
  statuses.CHECKLIST={complete:false,reason:"Limite excedido."};
  assert.throws(()=>mergeAttachmentInventories(d1(),drive({complete:false,modules:statuses}),"MTB2026"),/incompleto no módulo CHECKLIST/);
});

test("aceita evento inteiro ausente somente quando D1 está vazio",()=>{
  const statuses=Object.fromEntries(modules.map(m=>[m,{complete:false,reason:"Pasta do evento ausente."}]));
  const result=mergeAttachmentInventories(d1(),drive({complete:false,modules:statuses}),"MTB2026");
  assert.equal(result.complete,true);
  assert.equal(result.missingEmptyModules.length,5);
});

test("rejeita eventos divergentes e inventário D1 incompleto",()=>{
  assert.throws(()=>mergeAttachmentInventories(d1(),drive({eventId:"TRAIL2026"}),"MTB2026"),/incompatível/);
  assert.throws(()=>mergeAttachmentInventories({...d1(),complete:false},drive(),"MTB2026"),/D1 ausente, incompleto/);
});
