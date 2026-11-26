/**
 * =========================================================================================
 * ARQUIVO: src/app/api/dashboard/summary/route.ts
 * CAMADA:  API Route (HTTP Controller — Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  2.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Autentica o usuário, resolve a organização ativa (multi-tenant), avalia a matriz de
 * Entitlements (`subscription_status` + papel RBAC), consulta as colunas reais de
 * `public.unimed_staging` ordenadas por `data_importacao` e delega a agregação financeira
 * ao módulo de domínio `src/modules/dashboard/summary.service.ts`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação inicial da rota de resumo do dashboard.
 * - [25/11/2026] v1.1.0: Refatoração para delegar regras de agregação ao módulo `.ts`.
 * - [25/11/2026] v2.0.0: Consulta alinhada ao schema real (`num_contrato`, `data_importacao`,
 *   `coparticipacao_valor`, `status_integracao`).
 * - [26/11/2026] v2.1.0: Injeção do motor central de Entitlements (`evaluateEntitlements`)
 *   para controle unificado de assinatura ativa + permissões RBAC no Dashboard.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildDashboardSummary,
  RawUnimedStagingRecord,
} from "@/modules/dashboard/summary.service";
import { evaluateEntitlements } from "@/modules/billing/entitlements";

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
      .select("organization_id, role, organizations(subscription_status)")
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
    const orgData = Array.isArray(membership.organizations)
      ? membership.organizations[0]
      : membership.organizations;

    // Calcula permissões efetivas combinando assinatura ativa + papel RBAC
    const entitlements = evaluateEntitlements(
      orgData?.subscription_status,
      membership.role
    );

    // Verifica se a conexão TOTVS RM já está cadastrada para a organização
    const { data: rmConn } = await supabase
      .from("rm_connections")
      .select("id, base_url")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle();

    // Consulta as colunas reais de staging da organização
    const { data: rows, error } = await supabase
      .from("unimed_staging")
      .select(
        "id, num_contrato, data_importacao, coparticipacao_valor, status_integracao"
      )
      .eq("organization_id", orgId)
      .order("data_importacao", { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Erro ao consultar staging: ${error.message}` },
        { status: 500 }
      );
    }

    const summary = buildDashboardSummary(
      (rows ?? []) as RawUnimedStagingRecord[],
      Boolean(rmConn?.base_url)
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