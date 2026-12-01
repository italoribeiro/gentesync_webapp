/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/coupon/route.ts
 * CAMADA:  API Route Handler (Prévia de Cupom na Tela de Cobrança)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { planCode, code }: confere se a empresa pode usar o cupom no plano (primeira assinatura,
 * validade, planos, limite de usos) e devolve a mensagem e o valor da primeira cobrança com a
 * melhor oferta (campanha ou cupom; não se somam). Não grava nada: o cupom é registrado no
 * checkout. Somente quem pode gerenciar a cobrança (`owner`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/offers.ts`, `src/lib/billing/plans.ts`
 * - Consumido por: `src/services/billing.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { assertPermission } from "@/lib/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanByCode } from "@/lib/billing/plans";
import { previewCoupon } from "@/lib/billing/offers";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const bodySchema = z.object({ planCode: z.string().min(1), code: z.string().trim().min(1).max(60) });

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const ctx = await getActiveOrgContext();
    assertPermission(ctx.role, "billing:manage");
    const { planCode, code } = bodySchema.parse(body);

    const admin = createAdminClient();
    const moduleSlug = MODULE_SLUGS.COPARTICIPACAO;
    const plan = await getPlanByCode(admin, moduleSlug, planCode, ctx.organizationId);
    if (!plan) {
      return NextResponse.json({ status: "ERRO", mensagem: "O plano escolhido não está disponível." }, { status: 422 });
    }

    const preview = await previewCoupon(admin, ctx.organizationId, moduleSlug, plan, code);
    return NextResponse.json({ status: "SUCESSO", ...preview });
  } catch (error) {
    unstable_rethrow(error);
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    if (error instanceof Error && error.message.includes("Acesso negado (RBAC)")) {
      return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: 403 });
    }
    console.error("[GenteSync][Coupon] Falha na prévia do cupom:", error);
    return NextResponse.json({ status: "ERRO", mensagem: "Não foi possível conferir o cupom." }, { status: 500 });
  }
}
