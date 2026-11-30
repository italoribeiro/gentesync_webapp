/**
 * =========================================================================================
 * ARQUIVO: scripts/grant-platform-admin.mjs
 * CAMADA:  Operação / Segurança (Cadastro de Administrador da Plataforma)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Dá acesso ao painel `/admin` a um usuário (tabela `platform_admins`). ENSAIO por padrão: só
 * mostra o que faria. Com `--apply`, grava. Com `--create`, cria o usuário no Supabase Auth se
 * ele ainda não existir (e-mail confirmado e senha aleatória forte, exibida UMA vez no terminal;
 * troque depois pelo "esqueci a senha"). O app autenticador é cadastrado no primeiro acesso ao
 * painel. Use `--revoke` para retirar o acesso.
 *
 * USO:
 *   node scripts/grant-platform-admin.mjs --email admin@empresa.com --label "Equipe GenteSync"
 *   node scripts/grant-platform-admin.mjs --email admin@empresa.com --label "Equipe GenteSync" --create --apply
 *   node scripts/grant-platform-admin.mjs --email admin@empresa.com --revoke --apply
 *
 * PRÉ-REQUISITOS: `.env.local` com NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import fs from "node:fs";
import { randomBytes } from "node:crypto";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const flag = (name) => process.argv.includes(`--${name}`);

function loadEnv() {
  const env = {};
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].trim();
  }
  return env;
}

const env = loadEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
const email = arg("email")?.trim().toLowerCase();
const label = arg("label")?.trim() || "Equipe GenteSync";
const apply = flag("apply");

if (!url || !key) throw new Error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local.");
if (!email) throw new Error("Informe --email.");

const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

async function findUser() {
  for (let page = 1; page <= 50; page += 1) {
    const response = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=200`, { headers });
    if (!response.ok) throw new Error(`Falha ao listar usuários: ${response.status}`);
    const { users } = await response.json();
    const found = users.find((user) => user.email?.toLowerCase() === email);
    if (found) return found;
    if (users.length < 200) return null;
  }
  return null;
}

async function rest(path, init) {
  const response = await fetch(`${url}/rest/v1/${path}`, { ...init, headers: { ...headers, Prefer: "return=representation", ...init?.headers } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

let user = await findUser();
console.log(user ? `Usuário encontrado: ${user.id}` : "Usuário ainda não existe.");

if (!user && !flag("create")) {
  console.log("Use --create para criar o usuário.");
  process.exit(1);
}

const current = user ? await rest(`platform_admins?user_id=eq.${user.id}&select=user_id,label`) : [];
console.log(current?.length ? `Já é administrador (${current[0].label}).` : "Ainda não é administrador.");

if (!apply) {
  console.log(`ENSAIO: nada foi gravado. Repita com --apply para ${flag("revoke") ? "retirar" : "conceder"} o acesso.`);
  process.exit(0);
}

if (flag("revoke")) {
  if (user) await rest(`platform_admins?user_id=eq.${user.id}`, { method: "DELETE" });
  console.log("Acesso ao painel retirado.");
  process.exit(0);
}

if (!user) {
  const password = `Gs-${randomBytes(12).toString("base64url")}!9`;
  const response = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!response.ok) throw new Error(`Falha ao criar o usuário: ${response.status} ${await response.text()}`);
  user = await response.json();
  console.log(`Usuário criado. Senha inicial (anote agora, não será exibida de novo): ${password}`);
}

await rest("platform_admins?on_conflict=user_id", {
  method: "POST",
  headers: { Prefer: "resolution=merge-duplicates,return=representation" },
  body: JSON.stringify({ user_id: user.id, label }),
});

console.log(`Acesso ao painel concedido a ${email} (${label}). O app autenticador é cadastrado no primeiro acesso a /admin.`);
