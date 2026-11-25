/**
 * =========================================================================================
 * ARQUIVO: src/app/api/dashboard/summary/route.ts
 * CAMADA:  API Route (Server-Side Aggregation)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

interface StagingRow {
  id: string;
  batch_id: string | null;
  competence: string | null;
  status: string | null;
  amount_cents: number | null;
  history_synced: boolean | null;
  envelope_synced: boolean | null;
  created_at: string;
}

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

    const orgId = membership.organization_id;

    // Verifica se já existe conexão TOTVS RM configurada
    const { data: rmConn } = await supabase
      .from("rm_connections")
      .select("id, base_url")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle();

    // Busca registros do staging da organização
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

    const records = (rows ?? []) as StagingRow[];

    let totalRecords = 0;
    let totalAmountCents = 0;
    let historySyncedCount = 0;
    let envelopeSyncedCount = 0;
    let pendingCount = 0;

    const batchMap = new Map<
      string,
      {
        batchId: string;
        competence: string;
        createdAt: string;
        totalRecords: number;
        totalAmountCents: number;
        historySyncedCount: number;
        envelopeSyncedCount: number;
        pendingCount: number;
      }
    >();

    for (const row of records) {
      totalRecords += 1;
      const cents = Number(row.amount_cents ?? 0);
      totalAmountCents += cents;

      const isHistory = Boolean(row.history_synced);
      const isEnvelope = Boolean(row.envelope_synced);
      const isPending = !isHistory && !isEnvelope;

      if (isHistory) historySyncedCount += 1;
      if (isEnvelope) envelopeSyncedCount += 1;
      if (isPending) pendingCount += 1;

      const key = row.batch_id ?? row.competence ?? "Lote Padrão";
      const existing = batchMap.get(key);

      if (!existing) {
        batchMap.set(key, {
          batchId: key,
          competence: row.competence ?? "Não informada",
          createdAt: row.created_at,
          totalRecords: 1,
          totalAmountCents: cents,
          historySyncedCount: isHistory ? 1 : 0,
          envelopeSyncedCount: isEnvelope ? 1 : 0,
          pendingCount: isPending ? 1 : 0,
        });
      } else {
        existing.totalRecords += 1;
        existing.totalAmountCents += cents;
        if (isHistory) existing.historySyncedCount += 1;
        if (isEnvelope) existing.envelopeSyncedCount += 1;
        if (isPending) existing.pendingCount += 1;
      }
    }

    return NextResponse.json({
      rmConfigured: Boolean(rmConn?.base_url),
      kpis: {
        totalRecords,
        totalAmountCents,
        historySyncedCount,
        envelopeSyncedCount,
        pendingCount,
        totalBatches: batchMap.size,
      },
      batches: Array.from(batchMap.values()),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}