/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/coupons.ts
 * CAMADA:  Core / Administração (Cupons de Desconto)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cupons do painel: código (maiúsculas, 3 a 40 caracteres), % ou R$, planos (ou todos),
 * validade (de/até, inclusive), limite total de usos (ou sem limite) e duração do desconto (N
 * meses ou sem prazo). Vale só na primeira assinatura, um uso por empresa (`modules/billing/coupons.ts`).
 * Pausar/reativar; excluir só cupom nunca usado. O desconto nunca pode deixar a cobrança abaixo
 * de R$ 5,00 em nenhum plano do cupom. Tudo auditado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/app/api/admin/coupons/**`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { isValidCouponCode, normalizeCouponCode } from "@/modules/billing/coupons";
import { validateDiscount } from "@/modules/billing/pricing";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const MODULE = MODULE_SLUGS.COPARTICIPACAO;

export type CouponSituation = "scheduled" | "active" | "paused" | "expired" | "exhausted";

export interface AdminCouponView {
  id: string;
  code: string;
  description: string | null;
  kind: "percent" | "fixed";
  percentOff: number | null;
  amountOffCents: number | null;
  planCodes: string[] | null;
  planNames: string[];
  validFrom: string;
  validUntil: string | null;
  maxRedemptions: number | null;
  durationMonths: number | null;
  isActive: boolean;
  redemptions: number;
  situation: CouponSituation;
  createdAt: string;
}

export interface CouponInput {
  code: string;
  description: string | null;
  kind: "percent" | "fixed";
  /** % quando `percent`; centavos quando `fixed`. */
  value: number;
  planCodes: string[] | null;
  validFrom: string;
  validUntil: string | null;
  maxRedemptions: number | null;
  durationMonths: number | null;
  reason: string | null;
}

/**
 * Cupons do módulo (mais recentes primeiro), com usos e situação.
 */
export async function listCoupons(): Promise<AdminCouponView[]> {
  const client = createAdminClient();
  await io();
  const today = dateInSaoPaulo(new Date());

  const [coupons, plans, redemptions] = await Promise.all([
    client.from("coupons").select("*").eq("module_slug", MODULE).order("created_at", { ascending: false }),
    client.from("plans").select("id, code, name").eq("module_slug", MODULE),
    client.from("coupon_redemptions").select("coupon_id"),
  ]);
  for (const result of [coupons, plans, redemptions]) if (result.error) throw result.error;

  const planById = new Map((plans.data ?? []).map((plan) => [plan.id as string, plan]));

  return (coupons.data ?? []).map((row) => {
    const ids = (row.plan_ids as string[] | null) ?? null;
    const used = (redemptions.data ?? []).filter((item) => item.coupon_id === row.id).length;
    const max = (row.max_redemptions as number | null) ?? null;
    const until = (row.valid_until as string | null) ?? null;
    const situation: CouponSituation = !row.is_active
      ? "paused"
      : until !== null && until < today
        ? "expired"
        : max !== null && used >= max
          ? "exhausted"
          : (row.valid_from as string) > today
            ? "scheduled"
            : "active";

    return {
      id: row.id as string,
      code: row.code as string,
      description: (row.description as string | null) ?? null,
      kind: row.kind as "percent" | "fixed",
      percentOff: row.percent_off === null ? null : Number(row.percent_off),
      amountOffCents: (row.amount_off_cents as number | null) ?? null,
      planCodes: ids ? ids.map((id) => (planById.get(id)?.code as string) ?? id) : null,
      planNames: ids ? ids.map((id) => (planById.get(id)?.name as string) ?? "Plano removido") : [],
      validFrom: row.valid_from as string,
      validUntil: until,
      maxRedemptions: max,
      durationMonths: (row.duration_months as number | null) ?? null,
      isActive: row.is_active as boolean,
      redemptions: used,
      situation,
      createdAt: row.created_at as string,
    };
  });
}

/**
 * Cria um cupom.
 */
export async function createCoupon(admin: PlatformAdminContext, input: CouponInput): Promise<AdminCouponView> {
  const code = normalizeCouponCode(input.code);
  if (!isValidCouponCode(code)) {
    throw new BillingError("Código inválido: use de 3 a 40 letras, números, - ou _.", 422);
  }
  if (input.validUntil !== null && input.validUntil < input.validFrom) {
    throw new BillingError("A validade final deve ser igual ou posterior à inicial.", 422);
  }

  const client = createAdminClient();
  const { data: existing } = await client.from("coupons").select("id").eq("module_slug", MODULE).eq("code", code).maybeSingle();
  if (existing) throw new BillingError(`Já existe um cupom ${code}.`, 409);

  const { data: plans, error: plansError } = await client
    .from("plans")
    .select("id, code, name, price_cents, checkout_enabled")
    .eq("module_slug", MODULE)
    .is("archived_at", null);
  if (plansError) throw plansError;

  const targets = (plans ?? []).filter((plan) =>
    input.planCodes === null ? plan.checkout_enabled : input.planCodes.includes(plan.code as string)
  );
  if (targets.length === 0) throw new BillingError("Escolha ao menos um plano.", 422);
  for (const plan of targets) {
    const problem = validateDiscount(plan.price_cents as number, input.kind, input.value);
    if (problem) throw new BillingError(`${plan.name}: ${problem}`, 422);
  }

  const { data: inserted, error } = await client
    .from("coupons")
    .insert({
      module_slug: MODULE,
      code,
      description: input.description?.trim() || null,
      kind: input.kind,
      percent_off: input.kind === "percent" ? input.value : null,
      amount_off_cents: input.kind === "fixed" ? input.value : null,
      plan_ids: input.planCodes === null ? null : targets.map((plan) => plan.id as string),
      valid_from: input.validFrom,
      valid_until: input.validUntil,
      max_redemptions: input.maxRedemptions,
      duration_months: input.durationMonths,
      created_by: admin.userId,
    })
    .select("id")
    .single();
  if (error) throw error;

  await recordAdminAction(admin, {
    action: "coupon.create",
    targetType: "coupon",
    targetId: code,
    after: { ...input, code },
    reason: input.reason,
  });

  const view = (await listCoupons()).find((item) => item.id === inserted.id);
  if (!view) throw new BillingError("Cupom não encontrado após a criação.", 500);
  return view;
}

/**
 * Pausa ou reativa um cupom.
 */
export async function setCouponActive(admin: PlatformAdminContext, couponId: string, isActive: boolean): Promise<void> {
  const { data, error } = await createAdminClient()
    .from("coupons")
    .update({ is_active: isActive })
    .eq("id", couponId)
    .select("code")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new BillingError("Cupom não encontrado.", 404);

  await recordAdminAction(admin, {
    action: isActive ? "coupon.resume" : "coupon.pause",
    targetType: "coupon",
    targetId: data.code as string,
  });
}

/**
 * Exclui um cupom que nunca foi usado.
 */
export async function deleteCoupon(admin: PlatformAdminContext, couponId: string): Promise<void> {
  const client = createAdminClient();
  const { count } = await client.from("coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", couponId);
  if ((count ?? 0) > 0) throw new BillingError("Este cupom já foi usado. Pause em vez de excluir.", 409);

  const { data, error } = await client.from("coupons").delete().eq("id", couponId).select("code").maybeSingle();
  if (error) throw error;
  if (!data) throw new BillingError("Cupom não encontrado.", 404);

  await recordAdminAction(admin, { action: "coupon.delete", targetType: "coupon", targetId: data.code as string });
}
