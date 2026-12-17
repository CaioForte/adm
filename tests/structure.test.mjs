import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const read = (file) => readFileSync(resolve(root, file), "utf8");

test("Worker e painel possuem sintaxe JavaScript válida", () => {
  execFileSync(process.execPath, ["--check", "cloudflare/worker.js"], { cwd: root });
  execFileSync(process.execPath, ["--check", "js/main-v62.js"], { cwd: root });
});

test("Worker exporta o handler fetch do Cloudflare", () => {
  const worker = read("cloudflare/worker.js");
  assert.match(worker, /export\s+default\s*\{/);
  assert.match(worker, /async\s+fetch\s*\(request,\s*env\)/);
});

test("rotas essenciais estão presentes no Worker", () => {
  const worker = read("cloudflare/worker.js");
  for (const route of [
    "/health",
    "/admin/login",
    "/admin/registrations",
    "/admin/registration-edit",
    "/admin/registration-discount",
    "/public/categories",
    "/public/registrations",
    "/webhooks/infinitepay"
  ]) {
    assert.ok(worker.includes(route), `Rota ausente: ${route}`);
  }
});

test("rota de desconto exige validação de acesso ao evento", () => {
  const worker = read("cloudflare/worker.js");
  const routeBlock = worker.match(
    /if\s*\(url\.pathname\s*===\s*["']\/admin\/registration-discount["'][\s\S]{0,500}?\n\s*\}/
  );
  assert.ok(routeBlock, "Bloco da rota de desconto não encontrado");
  assert.match(routeBlock[0], /validarAcessoEventoRequisicao/);
  assert.match(routeBlock[0], /concederDescontoInscricao/);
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
});

test("login administrativo possui rate limiting dedicado por IP", () => {
  const worker = read("cloudflare/worker.js");
  assert.match(worker, /verificarBloqueioLogin\(request, env\)/);
  assert.match(worker, /registrarFalhaLogin\(env, controleLogin\.ipHash\)/);
  assert.match(worker, /admin-login/);
  assert.match(worker, /request_count \+ 1 >= 8/);
});

test("documentos administrativos usam Bearer token, nunca token na URL", () => {
  const worker = read("cloudflare/worker.js");
  const frontend = read("js/main-v62.js");
  assert.match(worker, /request\.headers\.get\("Authorization"\)/);
  assert.match(worker, /Bearer\\\\s\+\(\.\+\)/);
  assert.match(frontend, /Authorization: "Bearer " \+ session\.token/);
  assert.doesNotMatch(frontend, /new URLSearchParams\(\{\s*token:\s*session\.token,\s*fileId/);
});
