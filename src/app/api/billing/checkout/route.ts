/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/checkout/route.ts
 * CAMADA:  API Route Handler (Checkout de Assinatura)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Inicia (ou retoma) a assinatura do módulo Coparticipação para a organização do usuário e
 * devolve o link da fatura hospedada no Asaas. Exige a permissão `billing:manage` (somente o
 * `owner`). A ativação do módulo depende da confirmação de pagamento (webhook), não desta rota.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/checkout.ts`, `src/lib/rbac.ts`
 * - Consumido por: `src/services/billing.service.ts` (tela `/billing`)
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do endpoint de checkout.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { assertPermission } from "@/lib/rbac";
import { startCheckout } from "@/lib/billing/checkout";
import { BillingError } from "@/lib/billing/errors";
import { AsaasError } from "@/lib/billing/asaas/client";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

/**
 * POST /api/billing/checkout
 */
export async function POST() {
  try {
    const ctx = await getActiveOrgContext();
    assertPermission(ctx.role, "billing:manage");

    const result = await startCheckout(ctx, MODULE_SLUGS.COPARTICIPACAO);
    return NextResponse.json({ status: "SUCESSO", ...result });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    if (error instanceof BillingError) {
      return NextResponse.json(
        { status: "ERRO", mensagem: error.message },
        { status: error.httpStatus }
      );
    }

    if (error instanceof AsaasError) {
      console.error("[GenteSync][Billing] Falha no provedor:", error.message, error.requestId);
      return NextResponse.json(
        {
          status: "ERRO",
          mensagem: `Não foi possível concluir com o provedor de pagamento: ${error.message}`,
          requestId: error.requestId,
        },
        { status: 502 }
      );
    }

    if (error instanceof Error && error.message.includes("Acesso negado (RBAC)")) {
      return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: 403 });
    }

    console.error("[GenteSync][Billing] Falha no checkout:", error);
    const message = error instanceof Error ? error.message : "Erro ao iniciar o checkout.";
    return NextResponse.json({ status: "ERRO", mensagem: message }, { status: 500 });
  }
}
