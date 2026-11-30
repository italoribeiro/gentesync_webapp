/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/overview.ts
 * CAMADA:  Core / Administração (Visão Geral)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Carrega os dados da visão geral do painel (todas as empresas, `service_role`) e calcula os
 * indicadores com `modules/admin/overview.ts`. Cobranças: últimos 13 meses.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/app/api/admin/overview/route.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildPlatformOverview, type PlatformOverview } from "@/modules/admin/overview";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

/**
 * Indicadores da visão geral.
 */
export async function loadPlatformOverview(): Promise<PlatformOverview> {
  const client = createAdminClient();
  await io();
  const now = new Date();
  const since = new Date(now.getTime() - 400 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [orgs, subs, plans, charges, failed] = await Promise.all([
    client.from("organizations").select("id", { count: "exact", head: true }),
    client
      .from("module_subscriptions")
      .select("status, provider, plan_id, contracted_price_cents")
      .eq("module_slug", MODULE_SLUGS.COPARTICIPACAO),
    client.from("plans").select("id, price_cents"),
    client
      .from("billing_expected_charges")
      .select("status, expected_amount_cents, received_amount_cents, received_at, notes")
      .gte("due_date", since)
      .limit(10000),
    client
      .from("billing_events")
      .select("id", { count: "exact", head: true })
      .not("processing_error", "is", null),
  ]);

  for (const result of [orgs, subs, plans, charges, failed]) {
    if (result.error) throw result.error;
  }

  const priceOf = new Map((plans.data ?? []).map((plan) => [plan.id as string, plan.price_cents as number]));

  return buildPlatformOverview({
    totalClients: orgs.count ?? 0,
    subscriptions: (subs.data ?? []).map((sub) => ({
      status: sub.status as string,
      provider: (sub.provider as string | null) ?? null,
      contractedCents: (sub.contracted_price_cents as number | null) ?? null,
      planPriceCents: sub.plan_id ? priceOf.get(sub.plan_id as string) ?? null : null,
    })),
    charges: (charges.data ?? []).map((charge) => ({
      status: charge.status as string,
      expectedCents: charge.expected_amount_cents as number,
      receivedCents: (charge.received_amount_cents as number | null) ?? null,
      receivedAt: (charge.received_at as string | null) ?? null,
      notes: (charge.notes as string | null) ?? null,
    })),
    failedEvents: failed.count ?? 0,
    now,
  });
}
