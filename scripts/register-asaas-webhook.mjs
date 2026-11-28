/**
 * =========================================================================================
 * ARQUIVO: scripts/register-asaas-webhook.mjs
 * CAMADA:  Operação / Provisionamento (Webhook do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cadastra (de forma idempotente) o webhook do GenteSync na conta Asaas apontada por
 * `ASAAS_API_URL`/`ASAAS_API_KEY`, usando `ASAAS_WEBHOOK_TOKEN` como `authToken`.
 * - Antes de criar, lista os webhooks da conta: se já existir um com a mesma URL, não cria outro.
 *   A conta pode ser compartilhada com outros produtos; webhooks de terceiros nunca são tocados.
 * - Por padrão é um ENSAIO (não envia nada). Use `--apply` para criar de verdade.
 * - Toda chamada é auditada em `billing_provider_requests` (sem a chave de API).
 *
 * USO:
 *   node scripts/register-asaas-webhook.mjs --url https://gentesync.vercel.app/api/webhooks/billing
 *   node scripts/register-asaas-webhook.mjs --url <url> --email <contato> --apply
 *
 * PRÉ-REQUISITOS: `.env.local` com NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * ASAAS_API_URL, ASAAS_API_KEY (com `\$` escapado, como o Next exige) e ASAAS_WEBHOOK_TOKEN. A URL
 * pública já deve ter as mesmas variáveis cadastradas na Vercel (senão o Asaas acumula falhas e
 * pausa a fila após 15 tentativas).
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do script de cadastro do webhook.
 * =========================================================================================
 */

import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const EVENTS = [
  "PAYMENT_CREATED",
  "PAYMENT_UPDATED",
  "PAYMENT_CONFIRMED",
  "PAYMENT_RECEIVED",
  "PAYMENT_OVERDUE",
  "PAYMENT_DELETED",
  "PAYMENT_REFUNDED",
  "PAYMENT_PARTIALLY_REFUNDED",
  "PAYMENT_CHARGEBACK_REQUESTED",
  "SUBSCRIPTION_INACTIVATED",
  "SUBSCRIPTION_DELETED",
];

const ALLOWED_HOSTS = ["api-sandbox.asaas.com", "api.asaas.com"];

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function loadEnv() {
  const env = {};
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].trim().replace(/^\\\$/, "$");
  }
  return env;
}

const env = loadEnv();
const apply = process.argv.includes("--apply");
const url = arg("url");
const email = arg("email");

if (!url || !/^https:\/\//.test(url)) {
  console.error("Informe --url com a URL pública HTTPS do webhook.");
  process.exit(1);
}

for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ASAAS_API_URL", "ASAAS_API_KEY", "ASAAS_WEBHOOK_TOKEN"]) {
  if (!env[key]) {
    console.error(`Variável ausente no .env.local: ${key}`);
    process.exit(1);
  }
}

const apiOrigin = new URL(env.ASAAS_API_URL);
if (!ALLOWED_HOSTS.includes(apiOrigin.hostname)) {
  console.error(`ASAAS_API_URL inválida: ${apiOrigin.hostname}`);
  process.exit(1);
}

const baseUrl = `${apiOrigin.origin}/v3`;
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

/** Chamada ao Asaas com auditoria em billing_provider_requests. */
async function call(operation, method, path, body) {
  const id = randomUUID();
  const { error } = await admin.from("billing_provider_requests").insert({
    id,
    provider: "asaas",
    operation,
    http_method: method,
    endpoint: path,
    idempotency_key: id,
    // O authToken do webhook não é gravado na auditoria.
    request_payload: body ? { ...body, authToken: body.authToken ? "[omitido]" : undefined } : null,
  });
  if (error) throw new Error(`Auditoria: ${error.message}`);

  const startedAt = Date.now();
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { access_token: env.ASAAS_API_KEY, "Content-Type": "application/json", "User-Agent": "GenteSync/1.0" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { raw: text.slice(0, 2000) };
  }

  await admin
    .from("billing_provider_requests")
    .update({
      response_status: response.status,
      response_payload: parsed,
      responded_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      error_message: response.ok ? null : JSON.stringify(parsed?.errors ?? parsed).slice(0, 500),
      external_ref: typeof parsed?.id === "string" ? parsed.id : null,
    })
    .eq("id", id);

  if (!response.ok) {
    throw new Error(`Asaas ${response.status}: ${JSON.stringify(parsed?.errors ?? parsed)}`);
  }
  return parsed;
}

const existing = await call("webhook.list", "GET", "/webhooks?limit=100");
const found = (existing.data ?? []).find((hook) => hook.url === url);

if (found) {
  console.log(`Já existe um webhook para esta URL (id ${found.id}, ativo=${found.enabled}, fila interrompida=${found.interrupted}). Nada a fazer.`);
  process.exit(0);
}

console.log(`Webhooks na conta: ${existing.totalCount ?? (existing.data ?? []).length} (nenhum com esta URL).`);
console.log(`Será criado: ${url}\nEventos: ${EVENTS.join(", ")}\nE-mail de aviso: ${email ?? "(não informado)"}`);

if (!apply) {
  console.log("\nENSAIO: nada foi enviado. Rode novamente com --apply para criar.");
  process.exit(0);
}

const created = await call("webhook.create", "POST", "/webhooks", {
  name: "GenteSync",
  url,
  email,
  enabled: true,
  interrupted: false,
  apiVersion: 3,
  authToken: env.ASAAS_WEBHOOK_TOKEN,
  sendType: "SEQUENTIALLY",
  events: EVENTS,
});

console.log(`Webhook criado: ${created.id} (ativo=${created.enabled}).`);
