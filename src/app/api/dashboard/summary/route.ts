/**
 * =========================================================================================
 * ARQUIVO: src/app/api/dashboard/summary/route.ts
 * CAMADA:  API Route (HTTP Controller — Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  3.0.1
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Autentica o usuário, resolve a organização ativa (multi-tenant), avalia a matriz de
 * Entitlements (acesso ao módulo + papel RBAC), consulta as execuções em `public.agent_runs`
 * (uma por fatura) e delega a agregação financeira
 * ao módulo de domínio `src/modules/dashboard/summary.service.ts`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação inicial da rota de resumo do dashboard.
 * - [25/11/2026] v1.1.0: Refatoração para delegar regras de agregação ao módulo `.ts`.
 * - [25/11/2026] v2.0.0: Consulta alinhada ao schema real (`num_contrato`, `data_importacao`,
 *   `coparticipacao_valor`, `status_integracao`).
 * - [26/11/2026] v2.1.0: Injeção do motor central de Entitlements (`evaluateEntitlements`)
 *   para controle unificado de assinatura ativa + permissões RBAC no Dashboard.
 * - [28/11/2026] v2.2.0: Entitlements passam a usar o acesso por módulo (carga grátis). Corrigida a
 *   consulta da conexão RM (coluna `host_url`; antes `base_url` não existia).
 * - [28/11/2026] v3.0.0: Lotes e KPIs passam a vir de `agent_runs` (antes varria `unimed_staging`).
 * - [28/11/2026] v3.0.1: `agent_runs` lida pelo client admin filtrado pela organização (o usuário não tem privilégio na tabela).
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildDashboardSummary,
  RawAgentRunRecord,
} from "@/modules/dashboard/summary.service";
import { evaluateEntitlements } from "@/modules/billing/entitlements";
import { loadModuleAccess } from "@/lib/subscription-guard";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

/**
 * GET /api/dashboard/summary
 * Retorna KPIs consolidados, lotes por contrato, status da conexão TOTVS RM e a matriz
 * de Entitlements efetiva do usuário autenticado.
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    // Resolve organização ativa, papel RBAC e status da assinatura
    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!membership?.organization_id) {
      return NextResponse.json(
        { error: "Usuário sem organização vinculada." },
        { status: 403 }
      );
    }

    const orgId = membership.organization_id as string;
    // Calcula permissões efetivas combinando assinatura ativa + papel RBAC
    const entitlements = evaluateEntitlements(
      await loadModuleAccess(orgId, MODULE_SLUGS.COPARTICIPACAO),
      membership.role
    );

    // Verifica se a conexão TOTVS RM já está cadastrada para a organização
    const { data: rmConn } = await supabase
      .from("rm_connections")
      .select("id, host_url")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle();

    // Uma linha por fatura/carga (agent_runs), com totais e contadores por status.
    // Lida pelo servidor (service_role), sempre filtrando pela organização validada acima:
    // o papel authenticated não tem privilégio de tabela em agent_runs.
    const { data: rows, error } = await createAdminClient()
      .from("agent_runs")
      .select("reference_key, status, total_rows, total_amount, created_at, metadata")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Erro ao consultar execuções: ${error.message}` },
        { status: 500 }
      );
    }
    const summary = buildDashboardSummary(
      (rows ?? []) as RawAgentRunRecord[],
      Boolean(rmConn?.host_url)
    );

    return NextResponse.json({
      ...summary,
      entitlements,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}