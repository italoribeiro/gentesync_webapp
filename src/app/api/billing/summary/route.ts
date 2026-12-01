/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/summary/route.ts
 * CAMADA:  API Route Handler (Resumo de Cobrança da Organização)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Alimenta a tela `/billing`: catálogo de planos do módulo (o usuário escolhe), plano atual da
 * assinatura, plano sugerido pela faixa de funcionários declarada, estado de acesso ao módulo
 * (carga grátis, assinatura, carência) e as cobranças esperadas. As cobranças só são visíveis para
 * `owner` e `admin` (RLS de `billing_expected_charges`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/plans.ts`, `src/lib/subscription-guard.ts`
 * - Consumido por: `src/services/billing.service.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do resumo de cobrança.
 * - [28/11/2026] v2.0.0: Devolve o catálogo de planos (escolha do usuário), o plano atual e a
 *   sugestão pela faixa declarada, no lugar do plano único.
 * - [30/11/2026] v2.1.0: Informa cortesia (`courtesyUntil`) e desconto em vigor ou agendado (`discount`).
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse, loadModuleAccess } from "@/lib/subscription-guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/lib/rbac";
import { listPlanOptions, suggestPlanForOrganization } from "@/lib/billing/plans";
import { MODULE_SLUGS } from "@/modules/billing/module-access";
import { io } from "next/cache";
import { loadDiscountRules } from "@/lib/billing/pricing-sync";
import { activeDiscountOn } from "@/modules/billing/pricing";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";

/**
 * GET /api/billing/summary
 */
export async function GET() {
  try {
    const ctx = await getActiveOrgContext();
    const admin = createAdminClient();
    const moduleSlug = MODULE_SLUGS.COPARTICIPACAO;

    const [access, plans, suggestion, subscriptionResult, chargesResult] = await Promise.all([
      loadModuleAccess(ctx.organizationId, moduleSlug),
      listPlanOptions(admin, moduleSlug),
      suggestPlanForOrganization(admin, ctx.organizationId, moduleSlug),
      admin
        .from("module_subscriptions")
        .select("status, provider, plan_id, current_period_end, external_subscription_id, courtesy_until, contracted_price_cents")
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

    const subscription = subscriptionResult.data;

    // Cortesia e desconto em vigor (para avisos na tela; os valores cobrados vêm do Asaas).
    await io();
    const now = new Date();
    const today = dateInSaoPaulo(now);
    const courtesyUntil =
      subscription?.courtesy_until && new Date(subscription.courtesy_until).getTime() > now.getTime()
        ? (subscription.courtesy_until as string)
        : null;
    const rules = await loadDiscountRules(admin, ctx.organizationId, moduleSlug);
    const discount = activeDiscountOn(rules, today) ?? rules.find((rule) => rule.startsOn > today) ?? null;
    const currentPlan = subscription?.plan_id
      ? plans.find((plan) => plan.id === subscription.plan_id) ?? null
      : null;

    return NextResponse.json({
      moduleSlug,
      access: { state: access.state, isLocked: access.isLocked },
      canManageBilling: hasPermission(ctx.role, "billing:manage"),
      rangeLabel: suggestion.rangeLabel,
      suggestedPlanCode: suggestion.suggestedCode,
      currentPlanCode: currentPlan?.code ?? null,
      plans: plans.map((plan) => ({
        code: plan.code,
        name: plan.name,
        priceCents: plan.priceCents,
        maxLives: plan.maxLives,
        checkoutEnabled: plan.checkoutEnabled,
      })),
      subscription: subscription
        ? {
            status: subscription.status,
            provider: subscription.provider,
            currentPeriodEnd: subscription.current_period_end,
            hasProviderSubscription: Boolean(subscription.external_subscription_id),
          }
        : null,
      charges: chargesResult.data ?? [],
      courtesyUntil,
      discount: discount
        ? {
            kind: discount.kind,
            percentOff: discount.percentOff,
            amountOffCents: discount.amountOffCents,
            startsOn: discount.startsOn,
            endsOn: discount.endsOn,
          }
        : null,
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const message = error instanceof Error ? error.message : "Erro ao carregar a cobrança.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
