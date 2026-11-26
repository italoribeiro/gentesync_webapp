/**
 * =========================================================================================
 * ARQUIVO: src/app/api/dashboard/summary/route.ts
 * CAMADA:  API Route (HTTP Controller — Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Autentica o usuário, resolve a organização ativa (multi-tenant), consulta os dados
 * brutos no Supabase e delega a consolidação de KPIs e lotes ao módulo de domínio
 * `src/modules/dashboard/summary.service.ts`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação inicial da rota de resumo do dashboard.
 * - [25/11/2026] v1.1.0: Refatoração para delegar regras de agregação ao módulo `.ts`.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildDashboardSummary,
  RawStagingRecord,
} from "@/modules/dashboard/summary.service";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id")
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

    // Verifica se a conexão TOTVS RM já está cadastrada para a organização
    const { data: rmConn } = await supabase
      .from("rm_connections")
      .select("id, base_url")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle();

    // Consulta registros brutos de staging da organização
    const { data: rows, error } = await supabase
      .from("unimed_staging")
      .select(
        "id, batch_id, competence, status, amount_cents, history_synced, envelope_synced, created_at"
      )
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: `Erro ao consultar staging: ${error.message}` },
        { status: 500 }
      );
    }

    const summary = buildDashboardSummary(
      (rows ?? []) as RawStagingRecord[],
      Boolean(rmConn?.base_url)
    );

    return NextResponse.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}