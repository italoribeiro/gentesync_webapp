/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/checkout.ts
 * CAMADA:  Core / Billing (Orquestração do Checkout de Assinatura)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Inicia (ou retoma) a assinatura de um módulo para a organização:
 * 1. Resolve o plano pela faixa de funcionários; "sob consulta" não tem checkout.
 * 2. Garante a linha em `module_subscriptions` (uma por organização e módulo).
 * 3. Se já existe assinatura pendente no provedor, apenas devolve a fatura em aberto
 *    (evita criar assinaturas duplicadas).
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
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import type { ActiveOrgContext } from "@/lib/supabase/server";
import { loadModuleAccess } from "@/lib/subscription-guard";
import { resolvePlanForOrganization } from "@/lib/billing/plans";
import { ASAAS_PROVIDER, type AsaasCallContext } from "@/lib/billing/asaas/client";
import {
  ensureAsaasCustomer,
  type OrganizationBillingProfile,
} from "@/lib/billing/asaas/customers";
import {
  createAsaasSubscription,
  listAsaasSubscriptionPayments,
  type AsaasPayment,
} from "@/lib/billing/asaas/subscriptions";
import {
  centsToReais,
  dateInSaoPaulo,
  reaisToCents,
  referencePeriodOf,
  subscriptionExternalReference,
} from "@/modules/billing/asaas-mapping";

/**
 * Erro de regra de negócio do checkout (HTTP 4xx).
 */
export class BillingError extends Error {
  constructor(
    message: string,
    public readonly httpStatus: number
  ) {
    super(message);
    this.name = "BillingError";
  }
}

export interface CheckoutResult {
  /** Link da fatura hospedada no Asaas (Pix, boleto ou cartão). */
  invoiceUrl: string | null;
  dueDate: string | null;
  amountCents: number;
  planName: string;
  /** true quando já havia uma assinatura pendente e a fatura em aberto foi reaproveitada. */
  reused: boolean;
}

const PROFILE_COLUMNS =
  "id, name, cnpj, email_corporativo, admin_email, telefone_comercial, whatsapp, cep, logradouro, numero, complemento, bairro";

/**
 * Inicia ou retoma o checkout de assinatura do módulo.
 */
export async function startCheckout(
  ctx: ActiveOrgContext,
  moduleSlug: string
): Promise<CheckoutResult> {
  const admin = createAdminClient();
  const callCtx: AsaasCallContext = {
    organizationId: ctx.organizationId,
    moduleSlug,
    requestedBy: ctx.user.id,
  };

  // 1. Plano pela faixa de funcionários.
  const resolution = await resolvePlanForOrganization(admin, ctx.organizationId, moduleSlug);

  if (!resolution.plan) {
    throw new BillingError(
      resolution.reason === "no_range"
        ? "Informe a faixa de funcionários da empresa no cadastro para definir o plano."
        : "Não há plano disponível para a faixa de funcionários cadastrada. Fale com o suporte.",
      422
    );
  }

  const plan = resolution.plan;

  if (!plan.checkoutEnabled) {
    throw new BillingError(
      "O plano da sua faixa de funcionários é sob consulta. Entre em contato com o comercial.",
      422
    );
  }

  // 2. Acesso atual e linha da assinatura.
  const access = await loadModuleAccess(ctx.organizationId, moduleSlug);
  if (access.state === "subscribed" || access.state === "past_due_grace") {
    throw new BillingError("Este módulo já possui uma assinatura em vigor.", 409);
  }

  const { data: existingRows, error: readError } = await admin
    .from("module_subscriptions")
    .select("id, module_slug, status, external_customer_id, external_subscription_id")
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
      .select("id, module_slug, status, external_customer_id, external_subscription_id")
      .single();

    if (insertError) throw insertError;
    subscription = inserted;
  }

  // 3. Assinatura pendente já criada: devolve a fatura em aberto.
  if (subscription.external_subscription_id && subscription.status !== "canceled") {
    const pending = await listAsaasSubscriptionPayments(
      callCtx,
      subscription.external_subscription_id,
      "PENDING"
    );
    const open = pending.data.data?.[0] ?? null;

    return {
      invoiceUrl: open?.invoiceUrl ?? null,
      dueDate: open?.dueDate ?? null,
      amountCents: open?.value !== undefined ? reaisToCents(open.value) : plan.priceCents,
      planName: plan.name,
      reused: true,
    };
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

  const created = await createAsaasSubscription(callCtx, {
    customerId,
    valueInReais: centsToReais(plan.priceCents),
    nextDueDate: dateInSaoPaulo(new Date()),
    description: `GenteSync · ${plan.name}`,
    externalReference: subscriptionExternalReference(subscription.id),
  });

  // 5. Persiste os ids imediatamente.
  const { error: persistError } = await admin
    .from("module_subscriptions")
    .update({
      plan_id: plan.id,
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
      expected_amount_cents: plan.priceCents,
      source_request_id: created.requestId,
    });

    if (chargeError) {
      console.error("[GenteSync][Billing] Falha ao registrar a cobrança esperada:", chargeError);
    }
  }

  return {
    invoiceUrl: first?.invoiceUrl ?? null,
    dueDate: first?.dueDate ?? null,
    amountCents: plan.priceCents,
    planName: plan.name,
    reused: false,
  };
}
