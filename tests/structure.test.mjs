import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const read = (file) => readFileSync(resolve(root, file), "utf8");

test("JavaScript do painel possui sintaxe válida", () => {
  execFileSync(process.execPath, ["--check", "js/main-v62.js"], { cwd: root });
});







test("painel aponta para o Worker e possui integração de descontos", () => {
  const frontend = read("js/main-v62.js");
  assert.match(frontend, /WORKER_API_URL/);
  assert.match(frontend, /\/admin\/registration-discount/);
  assert.match(frontend, /concederDesconto/);
});

test("migration do histórico de descontos está versionada", () => {
  const migration = "cloudflare/migrations/20261212_registration_discount_history.sql";
  assert.ok(existsSync(resolve(root, migration)), "Migration de histórico não encontrada");
  const sql = read(migration);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS registration_discount_history/i);
  assert.match(sql, /discount_cents/i);
  assert.match(sql, /reason/i);
  assert.match(sql, /admin_id/i);
});

test("HTML do ADM carrega o painel JavaScript esperado", () => {
  const html = read("index.html");
  assert.match(html, /js\/main-v62\.js/);
  assert.match(html, /id=["']loginForm["']/);
  assert.ok(html.includes('id="eventRegistrationLimit"'));
  assert.ok(html.includes('id="eventCategoryLimits"'));
  assert.ok(read("js/main-v62.js").includes("limitesCategorias"));
  assert.ok(read("js/main-v62.js").includes("data-category-limit"));
});






test("módulo de retirada de kits exige foto e mantém controles individuais", () => {
  const html = read("index.html");
  const script = read("js/kit-pickup.js");
  const gas = read("backend/Codigo.gs");
  const api = read("js/main-v62.js");
  assert.match(html, /data-page="kits"/);
  assert.match(html, /id="kitPickupsRows"/);
  assert.match(html, /id="kitPickupPhoto"[^>]*capture="environment"/);
  assert.match(html, /js\/kit-pickup\.js/);
  assert.match(api, /carregarRetiradaKits/);
  assert.match(script, /action:"listar"/);
  assert.match(script, /action:"registrar"/);
  assert.match(script, /A foto de quem está recebendo o kit é obrigatória/);
  assert.match(script, /registration_id:item\.id/);
  assert.match(gas, /uploadKitPickupPhotoWorker/);
  assert.match(gas, /getKitPickupPhotoWorker/);
  assert.match(gas, /CHECKIN:"Chekin"/);
  assert.match(gas, /"Chekin" \+ numero/);
  assert.match(gas, /obterPastaRetiradaKitWorker_\(evento,registrationNumber,true\)/);
  execFileSync(process.execPath, ["--check", "js/kit-pickup.js"], { cwd: root });
});
