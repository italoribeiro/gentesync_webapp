/**
 * =========================================================================================
 * ARQUIVO: src/lib/supabase/admin.ts
 * CAMADA:  Core Infrastructure / Supabase Admin Client (Server-Only)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Instancia um cliente Supabase privilegiado utilizando `SUPABASE_SERVICE_ROLE_KEY`
 * exclusivamente em rotas de servidor (API Routes) para operações administrativas como
 * criação direta de usuários pelo Master sem encerrar a sessão ativa.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do helper administrativo server-only.
 * =========================================================================================
 */

import { createClient } from "@supabase/supabase-js";

/**
 * Retorna cliente Supabase com privilégios de serviço (nunca importar em Client Components).
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Variável SUPABASE_SERVICE_ROLE_KEY não configurada no servidor."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}