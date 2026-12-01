/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/checkout.ts
 * CAMADA:  Core / Billing (Orquestração do Checkout de Assinatura)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.3.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Inicia (ou retoma) a assinatura de um módulo para a organização:
 * 1. Valida o plano escolhido pelo usuário (preço e limite vêm do banco); "sob consulta" não tem checkout.
 * 2. Garante a linha em `module_subscriptions` (uma por organização e módulo).
 * 3. Se já existe assinatura no provedor: devolve a fatura em aberto (pendente ou vencida), sem
 *    criar duplicadas; se a assinatura ficou vazia (cobrança removida no painel do Asaas), descarta
 *    e recria; se já foi paga, apenas atualiza o acesso.
 * 4. Garante o cliente no Asaas (grupo "GenteSync"), cria a assinatura e persiste os ids
 *    imediatamente (a referência externa permite recuperar qualquer falha intermediária).
 * 5. Registra a primeira cobrança em `billing_expected_charges` (o que esperamos receber).
 * A ativação do módulo NÃO ocorre aqui: depende da confirmação de pagamento (webhook).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `plans.ts`, `asaas/*`, `src/lib/subscription-guard.ts`
 * - Consumido por: `src/app/api/billing/checkout/route.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do checkout de assinatura via Asaas.
 * - [28/11/2026] v2.0.0: Plano escolhido pelo usuário (`planCode`); troca de plano antes do pagamento recria a
 *   assinatura; 1º vencimento em D+3.
 * - [28/11/2026] v1.1.0: Autorrecuperação: reaproveita fatura vencida, recria assinatura vazia e atualiza o acesso se
 *   já paga. `BillingError` movido para `errors.ts`.
 * - [29/11/2026] v2.1.0: Prazo do 1º vencimento vem de `billing_settings.first_due_days`; grava o
 *   valor contratado (`contracted_price_cents`).
 * - [30/11/2026] v2.2.0: Valor com o desconto da empresa (`modules/billing/pricing.ts`).
 * - [01/12/2026] v2.3.0: Campanha em vigor e cupom (primeira assinatura) aplicados à nova assinatura.
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { BillingError } from "@/lib/billing/errors";
import type { ActiveOrgContext } from "@/lib/supabase/server";
import { loadModuleAccess } from "@/lib/subscription-guard";
import { getPlanByCode } from "@/lib/billing/plans";
import { AsaasError, ASAAS_PROVIDER, type AsaasCallContext } from "@/lib/billing/asaas/client";
import {
  ensureAsaasCustomer,
  type OrganizationBillingProfile,
} from "@/lib/billing/asaas/customers";
import {
  createAsaasSubscription,
  deleteAsaasSubscription,
  listAsaasSubscriptionPayments,
  type AsaasPayment,
} from "@/lib/billing/asaas/subscriptions";
import {
  addDaysToDate,
  centsToReais,
  dateInSaoPaulo,
  reaisToCents,
  referencePeriodOf,
  subscriptionExternalReference,
} from "@/modules/billing/asaas-mapping";
import { chargeStatusFromAsaas } from "@/modules/billing/billing-state";
import { syncModuleSubscription } from "@/lib/billing/sync";
import { readPlatformSetting } from "@/lib/billing/settings";
import { loadDiscountRules, syncSubscriptionPricingSafely } from "@/lib/billing/pricing-sync";
import {
  applyCampaignToNewSubscription,
  applyCouponToNewSubscription,
  evaluateCoupon,
  resetPendingOffers,
} from "@/lib/billing/offers";
import { MIN_CHARGE_CENTS, priceOnDate } from "@/modules/billing/pricing";

export { BillingError };

export interface CheckoutResult {
  /** Link da fatura hospedada no Asaas (Pix, boleto ou cartão). */
  invoiceUrl: string | null;
  dueDate: string | null;
  amountCents: number;
  planName: string;
  /** true quando já havia uma assinatura pendente e a fatura em aberto foi reaproveitada. */
  reused: boolean;
  /** Campanha aplicada à nova assinatura (se houver). */
  campaignName?: string | null;
  /** Cupom aplicado à nova assinatura (se houver). */
  couponCode?: string | null;
}

const PROFILE_COLUMNS =
  "id, name, cnpj, email_corporativo, admin_email, telefone_comercial, whatsapp, cep, logradouro, numero, complemento, bairro";


/**
 * Inicia ou retoma o checkout de assinatura do módulo com o plano ESCOLHIDO pelo usuário.
 *
 * @param planCode Código do plano (o preço e o limite vêm sempre do banco, nunca do navegador)
 */
export async function startCheckout(
  ctx: ActiveOrgContext,
  moduleSlug: string,
  planCode: string,
  couponCode: string | null = null
): Promise<CheckoutResult> {
  const admin = createAdminClient();
  const callCtx: AsaasCallContext = {
    organizationId: ctx.organizationId,
    moduleSlug,
    requestedBy: ctx.user.id,
  };

  // 1. Plano escolhido (validado no servidor).
  const plan = await getPlanByCode(admin, moduleSlug, planCode, ctx.organizationId);

  if (!plan) {
    throw new BillingError("O plano escolhido não está disponível.", 422);
  }

  if (!plan.checkoutEnabled) {
    throw new BillingError(
      "Este plano é sob consulta. Entre em contato com o comercial para contratar.",
      422
    );
  }

  // 1b. Cupom: confere antes de qualquer alteração (erro claro, sem mexer na assinatura atual).
  if (couponCode) {
    const { problem } = await evaluateCoupon(admin, ctx.organizationId, moduleSlug, plan.id, couponCode);
    if (problem) throw new BillingError(problem, 422);
  }

  // 2. Acesso atual e linha da assinatura.
  const access = await loadModuleAccess(ctx.organizationId, moduleSlug);
  if (access.state === "subscribed" || access.state === "past_due_grace") {
    throw new BillingError("Este módulo já possui uma assinatura em vigor.", 409);
  }

  const { data: existingRows, error: readError } = await admin
    .from("module_subscriptions")
    .select("id, module_slug, status, plan_id, external_customer_id, external_subscription_id")
    .eq("organization_id", ctx.organizationId);

  if (readError) throw readError;

  const rows = existingRows ?? [];
  let subscription = rows.find((row) => row.module_slug === moduleSlug) ?? null;
  const knownCustomerId =
    rows.find((row) => row.external_customer_id)?.external_customer_id ?? null;

  if (!subscription) {
    const { data: inserted, error: insertError } = await admin
      .from("module_subscriptions")
      .insert({ organization_id: ctx.organizationId, module_slug: moduleSlug })
      .select("id, module_slug, status, plan_id, external_customer_id, external_subscription_id")
      .single();

    if (insertError) throw insertError;
    subscription = inserted;
  }

  // 3. Assinatura já criada no provedor: reaproveita a fatura em aberto (pendente ou vencida). Se a
  //    assinatura ficou vazia (sem fatura e sem pagamento, ex.: cobrança removida no painel do
  //    Asaas), descarta e recria. Se já foi paga, apenas atualiza o acesso.
  if (subscription.external_subscription_id && subscription.status !== "canceled") {
    const providerSubscriptionId: string = subscription.external_subscription_id;
    const listed = await listAsaasSubscriptionPayments(callCtx, providerSubscriptionId);
    const payments = listed.data.data ?? [];

    const alreadyPaid = payments.some(
      (payment) => chargeStatusFromAsaas(payment.status, payment.deleted) === "confirmed"
    );

    if (alreadyPaid) {
      await syncModuleSubscription(ctx.organizationId, moduleSlug, ctx.user.id);
      throw new BillingError(
        "O pagamento desta assinatura já foi confirmado. Atualizamos o seu acesso.",
        409
      );
    }

    // Mesma escolha de plano e fatura em aberto: reaproveita (sem criar duplicada).
    const open = payments.find(
      (payment) => payment.status === "PENDING" || payment.status === "OVERDUE"
    );

    // Mesmo plano e sem cupom novo: reaproveita a fatura em aberto. Com cupom, recria para aplicá-lo.
    if (open && subscription.plan_id === plan.id && !couponCode) {
      return {
        invoiceUrl: open.invoiceUrl ?? null,
        dueDate: open.dueDate ?? null,
        amountCents: open.value !== undefined ? reaisToCents(open.value) : plan.priceCents,
        planName: plan.name,
        reused: true,
      };
    }

    // Plano diferente (trocou antes de pagar) ou assinatura vazia: descarta e recria.
    await discardEmptySubscription(admin, callCtx, subscription.id, providerSubscriptionId);
    subscription = { ...subscription, external_subscription_id: null, status: "inactive" };
  }

  // 4. Cliente (grupo GenteSync) e assinatura no Asaas.
  const { data: profile, error: profileError } = await admin
    .from("organizations")
    .select(PROFILE_COLUMNS)
    .eq("id", ctx.organizationId)
    .single();

  if (profileError) throw profileError;

  const { customerId } = await ensureAsaasCustomer(
    callCtx,
    profile as OrganizationBillingProfile,
    knownCustomerId
  );

  // Dias até o 1º vencimento: parâmetro do painel de administração (padrão 3). O valor é o preço
  // do plano com o desconto da empresa vigente nesse vencimento (nunca abaixo do mínimo do Asaas).
  const firstDueDate = addDaysToDate(dateInSaoPaulo(new Date()), await readPlatformSetting("first_due_days"));

  // Ofertas da nova assinatura: desfaz as de uma tentativa anterior não paga e aplica a campanha em
  // vigor para o plano (o cupom entra junto; vale só o maior desconto em cada vencimento).
  await resetPendingOffers(admin, ctx.organizationId, moduleSlug);
  const campaignName = await applyCampaignToNewSubscription(
    admin,
    ctx.organizationId,
    moduleSlug,
    { id: plan.id, priceCents: plan.priceCents },
    firstDueDate
  );
  const coupon = couponCode
    ? await applyCouponToNewSubscription(admin, ctx.organizationId, moduleSlug, plan.id, couponCode, firstDueDate)
    : null;
  const discountRules = await loadDiscountRules(admin, ctx.organizationId, moduleSlug);
  const priceCents = Math.max(MIN_CHARGE_CENTS, priceOnDate(plan.priceCents, discountRules, firstDueDate));

  const created = await createAsaasSubscription(callCtx, {
    customerId,
    valueInReais: centsToReais(priceCents),
    nextDueDate: firstDueDate,
    description: `GenteSync · ${plan.name}`,
    externalReference: subscriptionExternalReference(subscription.id),
  });

  // 5. Persiste os ids imediatamente.
  const { error: persistError } = await admin
    .from("module_subscriptions")
    .update({
      plan_id: plan.id,
      contracted_price_cents: priceCents,
      status: "pending",
      provider: ASAAS_PROVIDER,
      external_customer_id: customerId,
      external_subscription_id: created.data.id,
    })
    .eq("id", subscription.id);

  if (persistError) throw persistError;

  // 6. Primeira cobrança (gerada pelo Asaas na criação) e razão do esperado.
  const payments = await listAsaasSubscriptionPayments(callCtx, created.data.id);
  const first: AsaasPayment | null = payments.data.data?.[0] ?? null;

  if (first?.dueDate) {
    const { error: chargeError } = await admin.from("billing_expected_charges").insert({
      organization_id: ctx.organizationId,
      module_slug: moduleSlug,
      subscription_id: subscription.id,
      plan_id: plan.id,
      provider: ASAAS_PROVIDER,
      external_subscription_id: created.data.id,
      external_charge_id: first.id,
      reference_period: referencePeriodOf(first.dueDate),
      due_date: first.dueDate,
      expected_amount_cents: priceCents,
      source_request_id: created.requestId,
    });

    if (chargeError) {
      console.error("[GenteSync][Billing] Falha ao registrar a cobrança esperada:", chargeError);
    }
  }

  // Próximas cobranças: valor conforme o desconto vigente em cada vencimento.
  await syncSubscriptionPricingSafely(ctx.organizationId, moduleSlug);

  return {
    invoiceUrl: first?.invoiceUrl ?? null,
    dueDate: first?.dueDate ?? null,
    amountCents: priceCents,
    planName: plan.name,
    reused: false,
    campaignName,
    couponCode: coupon?.code ?? null,
  };
}

/**
 * Descarta uma assinatura que não tem fatura em aberto nem pagamento: remove no provedor (404 =
 * já removida), cancela no razão as cobranças ainda esperadas e libera a linha local para uma
 * nova assinatura.
 */
async function discardEmptySubscription(
  admin: SupabaseClient,
  callCtx: AsaasCallContext,
  localSubscriptionId: string,
  providerSubscriptionId: string
): Promise<void> {
  try {
    await deleteAsaasSubscription(callCtx, providerSubscriptionId);
  } catch (error) {
    if (!(error instanceof AsaasError && error.status === 404)) throw error;
  }

  const { error: chargesError } = await admin
    .from("billing_expected_charges")
    .update({
      status: "canceled",
      notes: "ASSINATURA_DESCARTADA: sem fatura em aberto nem pagamento no provedor.",
    })
    .eq("subscription_id", localSubscriptionId)
    .in("status", ["expected", "overdue"]);

  if (chargesError) throw chargesError;

  const { error } = await admin
    .from("module_subscriptions")
    .update({ external_subscription_id: null, status: "inactive" })
    .eq("id", localSubscriptionId);

  if (error) throw error;
}