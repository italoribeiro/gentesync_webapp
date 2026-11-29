/**
 * =========================================================================================
 * ARQUIVO: scripts/apply-migration.mjs
 * CAMADA:  Operação / Banco de Dados (Aplicação de Migrations)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aplica um arquivo de `supabase/migrations/` pela Management API do Supabase, com segurança:
 * - ENSAIO por padrão: executa a migration e, no fim, dispara uma exceção proposital que DESFAZ a
 *   transação inteira. Qualquer erro de SQL aparece sem alterar o banco.
 * - `--apply` executa de verdade, numa única transação (`begin ... commit`).
 * - Opcional `--verify "<sql>"`: consulta somente leitura executada depois, no estado real do banco
 *   (no ensaio, a consulta roda dentro da transação, antes da exceção, e o resultado é devolvido
 *   na mensagem).
 * Os comandos `begin;`/`commit;` do arquivo são removidos (o script controla a transação).
 *
 * USO:
 *   node scripts/apply-migration.mjs --file supabase/migrations/005_x.sql
 *   node scripts/apply-migration.mjs --file supabase/migrations/005_x.sql --apply
 *
 * PRÉ-REQUISITOS: `.env.local` com NEXT_PUBLIC_SUPABASE_URL e SUPABASE_ACCESS_TOKEN (token pessoal
 * COM permissão de escrita; só deve existir na máquina de quem aplica migrations).
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação (ensaio por padrão e aplicação com `--apply`).
 * =========================================================================================
 */

import fs from "node:fs";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function loadEnv() {
  const env = {};
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].trim();
  }
  return env;
}

const env = loadEnv();
const file = arg("file");
const apply = process.argv.includes("--apply");
const verify = arg("verify");

if (!file || !fs.existsSync(file)) {
  console.error("Informe --file com o caminho de uma migration existente.");
  process.exit(1);
}

if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_ACCESS_TOKEN) {
  console.error("Faltam NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_ACCESS_TOKEN no .env.local.");
  process.exit(1);
}

const ref = new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
const migration = fs
  .readFileSync(file, "utf8")
  .replace(/^\s*begin;\s*$/gim, "")
  .replace(/^\s*commit;\s*$/gim, "");

async function run(query, readOnly = false) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, read_only: readOnly }),
  });
  const text = await response.text();
  return { status: response.status, text };
}

if (!apply) {
  const probe = `
do $probe$
declare v_check text := '';
begin
  ${
    verify
      ? `select coalesce(json_agg(t)::text, '[]') into v_check from (${verify.replace(/;\s*$/, "")}) t;`
      : ""
  }
  raise exception 'ENSAIO_OK (nada foi gravado) %', v_check;
end
$probe$;`;

  const result = await run(`${migration}\n${probe}`);
  const message = result.text.replace(/\\n/g, "\n");
  if (message.includes("ENSAIO_OK")) {
    console.log("ENSAIO: a migration executa sem erros e foi desfeita.");
    const detail = message.match(/ENSAIO_OK \(nada foi gravado\) ([^"\n]*)/);
    if (detail && detail[1].trim()) console.log("Verificação (dentro da transação):", detail[1].trim());
    process.exit(0);
  }
  console.error("ENSAIO FALHOU:", result.text.slice(0, 1500));
  process.exit(1);
}

const applied = await run(`begin;\n${migration}\ncommit;`);
if (applied.status >= 300) {
  console.error("FALHA AO APLICAR:", applied.text.slice(0, 1500));
  process.exit(1);
}
console.log("Migration aplicada com sucesso.");

if (verify) {
  const check = await run(verify, true);
  console.log("Verificação:", check.text.slice(0, 1500));
}
