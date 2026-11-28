/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/summary/route.ts
 * CAMADA:  API Route Handler (Resumo de Cobrança da Organização)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Alimenta a tela `/billing`: plano da empresa (pela faixa de funcionários), estado de acesso
 * ao módulo (carga grátis, assinatura, carência) e as cobranças esperadas. As cobranças só são
 * visíveis para `owner` e `admin` (RLS de `billing_expected_charges`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/plans.ts`, `src/lib/subscription-guard.ts`
 * - Consumido por: `src/services/billing.service.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do resumo de cobrança.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/lib/rbac";
import { loadModuleAccess } from "@/lib/subscription-guard";
import { resolvePlanForOrganization } from "@/lib/billing/plans";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

/**
 * GET /api/billing/summary
 */
export async function GET() {
  try {
    const ctx = await getActiveOrgContext();
    const admin = createAdminClient();
    const moduleSlug = MODULE_SLUGS.COPARTICIPACAO;

    const [access, resolution, subscriptionResult, chargesResult] = await Promise.all([
      loadModuleAccess(ctx.organizationId, moduleSlug),
      resolvePlanForOrganization(admin, ctx.organizationId, moduleSlug),
      admin
        .from("module_subscriptions")
        .select("status, provider, current_period_end, external_subscription_id")
        .eq("organization_id", ctx.organizationId)
        .eq("module_slug", moduleSlug)
        .maybeSingle(),
      ctx.supabase
        .from("billing_expected_charges")
        .select("id, reference_period, due_date, expected_amount_cents, status, received_amount_cents")
        .eq("organization_id", ctx.organizationId)
        .eq("module_slug", moduleSlug)
        .order("due_date", { ascending: false })
        .limit(12),
    ]);

    if (subscriptionResult.error) throw subscriptionResult.error;

    return NextResponse.json({
      moduleSlug,
      access: { state: access.state, isLocked: access.isLocked },
      canManageBilling: hasPermission(ctx.role, "billing:manage"),
      rangeLabel: resolution.rangeLabel,
      planProblem: resolution.reason,
      plan: resolution.plan
        ? {
            name: resolution.plan.name,
            priceCents: resolution.plan.priceCents,
            billingCycle: resolution.plan.billingCycle,
            checkoutEnabled: resolution.plan.checkoutEnabled,
          }
        : null,
      subscription: subscriptionResult.data
        ? {
            status: subscriptionResult.data.status,
            provider: subscriptionResult.data.provider,
            currentPeriodEnd: subscriptionResult.data.current_period_end,
            hasProviderSubscription: Boolean(subscriptionResult.data.external_subscription_id),
          }
        : null,
      charges: chargesResult.data ?? [],
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const message = error instanceof Error ? error.message : "Erro ao carregar a cobrança.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
