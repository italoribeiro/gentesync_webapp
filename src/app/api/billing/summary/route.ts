/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/summary/route.ts
 * CAMADA:  API Route Handler (Resumo de Cobrança da Organização)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.4.0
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
 * - [01/12/2026] v2.2.0: `plans` = cartões da vitrine (públicos + privados liberados, com campanha);
 *   `couponEligible` (cupom só na primeira assinatura).
 * - [01/12/2026] v2.3.0: `pendingPlanChange`, `openProration` e `cancellation` (troca de plano e cancelamento).
 * - [02/12/2026] v2.4.0: `currentPlan` e `usage` (vidas do ciclo e fora do plano) para o card "Seu plano".
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse, loadModuleAccess } from "@/lib/subscription-guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/lib/rbac";
import { getPlanById, suggestPlanForOrganization } from "@/lib/billing/plans";
import { loadPlanCardsFor } from "@/lib/billing/public-catalog";
import { hasEverPaid } from "@/lib/billing/offers";
import { applyDuePlanChangesSafely, loadOpenProration } from "@/lib/billing/plan-change";
import { MODULE_SLUGS } from "@/modules/billing/module-access";
import { io } from "next/cache";
import { loadDiscountRules } from "@/lib/billing/pricing-sync";
import { bestDiscountOn } from "@/modules/billing/pricing";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";
import { countLivesInCycle, countOutOfPlanLives } from "@/lib/plan-usage";

/**
 * GET /api/billing/summary
 */
export async function GET() {
  try {
    const ctx = await getActiveOrgContext();
    const admin = createAdminClient();
    const moduleSlug = MODULE_SLUGS.COPARTICIPACAO;

    // Downgrade agendado cuja data chegou é aplicado antes de montar a tela.
    await applyDuePlanChangesSafely(ctx.organizationId);

    const [access, plans, suggestion, subscriptionResult, chargesResult] = await Promise.all([
      loadModuleAccess(ctx.organizationId, moduleSlug),
      loadPlanCardsFor(ctx.organizationId),
      suggestPlanForOrganization(admin, ctx.organizationId, moduleSlug),
      admin
        .from("module_subscriptions")
        .select("status, provider, plan_id, current_period_end, external_subscription_id, courtesy_until, contracted_price_cents, pending_plan_id, pending_plan_effective_on, cancel_requested_at")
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
    // O plano atual pode estar fora da vitrine (inativo, arquivado ou privado não liberado).
    const currentPlan = subscription?.plan_id ? await getPlanById(admin, subscription.plan_id) : null;
    const pendingPlan = subscription?.pending_plan_id ? await getPlanById(admin, subscription.pending_plan_id) : null;
    const openProration = await loadOpenProration(admin, ctx.organizationId, moduleSlug);
    // Uso de vidas do ciclo (card "Seu plano" e convite ao upgrade).
    const [lives, outOfPlanLives] = await Promise.all([
      countLivesInCycle(ctx.organizationId, moduleSlug),
      countOutOfPlanLives(ctx.organizationId),
    ]);
    const rules = await loadDiscountRules(admin, ctx.organizationId, moduleSlug);
    const discount =
      bestDiscountOn(currentPlan?.priceCents ?? 0, rules, today) ??
      rules
        // Agendado de verdade: começa depois de hoje e tem janela não vazia (encerrado antes de começar não conta).
        .filter((rule) => rule.startsOn > today && (rule.endsOn === null || rule.endsOn > rule.startsOn))
        .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0] ??
      null;

    return NextResponse.json({
      moduleSlug,
      access: { state: access.state, isLocked: access.isLocked },
      canManageBilling: hasPermission(ctx.role, "billing:manage"),
      rangeLabel: suggestion.rangeLabel,
      suggestedPlanCode: suggestion.suggestedCode,
      currentPlanCode: currentPlan?.code ?? null,
      currentPlan: currentPlan
        ? {
            code: currentPlan.code,
            name: currentPlan.name,
            priceCents: (subscription?.contracted_price_cents as number | null) ?? currentPlan.priceCents,
            maxLives: currentPlan.maxLives,
          }
        : null,
      usage: lives.policy
        ? { used: lives.used, limit: lives.policy.limit, source: lives.policy.source, outOfPlanLives }
        : null,
      plans,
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
      // Cupom só na primeira assinatura (a empresa nunca teve cobrança confirmada).
      couponEligible: !(await hasEverPaid(admin, ctx.organizationId)),
      pendingPlanChange: pendingPlan
        ? { planCode: pendingPlan.code, planName: pendingPlan.name, effectiveOn: subscription?.pending_plan_effective_on ?? null }
        : null,
      openProration: openProration
        ? { amountCents: openProration.amountCents, dueDate: openProration.dueDate, status: openProration.status }
        : null,
      cancellation:
        subscription?.cancel_requested_at && subscription.status === "canceled"
          ? { requestedAt: subscription.cancel_requested_at, accessUntil: subscription.current_period_end }
          : null,
      discount: discount
        ? {
            kind: discount.kind,
            percentOff: discount.percentOff,
            amountOffCents: discount.amountOffCents,
            priceCents: discount.priceCents ?? null,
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
