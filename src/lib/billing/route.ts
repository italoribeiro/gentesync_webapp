/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/route.ts
 * CAMADA:  Core / Billing (Envelope das Rotas de Cobrança do Cliente)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Rotas de cobrança que ALTERAM a assinatura (troca de plano, cancelamento, reativação) passam por
 * `withBillingManager`: exige sessão e a permissão `billing:manage` (proprietário) e converte erros
 * em HTTP: 401/400 (guarda), 403 (RBAC), 4xx de `BillingError`, 502 (Asaas), 500 (demais).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `api/billing/plan-change/**`, `api/billing/cancel`, `api/billing/reactivate`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getActiveOrgContext, type ActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { assertPermission } from "@/lib/rbac";
import { BillingError } from "@/lib/billing/errors";
import { AsaasError } from "@/lib/billing/asaas/client";

export async function withBillingManager<T>(handler: (ctx: ActiveOrgContext) => Promise<T>): Promise<NextResponse> {
  try {
    const ctx = await getActiveOrgContext();
    assertPermission(ctx.role, "billing:manage");
    const data = await handler(ctx);
    return NextResponse.json({ status: "SUCESSO", data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    unstable_rethrow(error);
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    if (error instanceof BillingError) {
      return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: error.httpStatus });
    }
    if (error instanceof AsaasError) {
      return NextResponse.json(
        { status: "ERRO", mensagem: `Não foi possível concluir com o provedor de pagamento: ${error.message}` },
        { status: 502 }
      );
    }
    if (error instanceof Error && error.message.includes("Acesso negado (RBAC)")) {
      return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: 403 });
    }
    console.error("[GenteSync][Billing] Falha na operação da assinatura:", error);
    return NextResponse.json({ status: "ERRO", mensagem: "Erro ao alterar a assinatura." }, { status: 500 });
  }
}
