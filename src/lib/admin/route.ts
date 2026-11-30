/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/route.ts
 * CAMADA:  Core / Administração (Envelope das Rotas de API do Painel)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Toda rota `/api/admin/**` passa por `withPlatformAdmin`: exige administrador com MFA
 * (`requirePlatformAdminApi`), responde sem cache e converte erros em HTTP:
 * 401/403/404 (guarda), 400 (zod), 4xx de `BillingError`, 502 (Asaas) e 500 (demais).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/guard.ts`
 * - Consumido por: `src/app/api/admin/**`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import {
  adminErrorResponse,
  requirePlatformAdminApi,
  type PlatformAdminContext,
} from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { AsaasError } from "@/lib/billing/asaas/client";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Executa o handler com o administrador autenticado e devolve JSON.
 */
export async function withPlatformAdmin<T>(
  handler: (admin: PlatformAdminContext) => Promise<T>
): Promise<NextResponse> {
  try {
    const admin = await requirePlatformAdminApi();
    const data = await handler(admin);
    return NextResponse.json({ status: "SUCESSO", data }, { headers: NO_STORE });
  } catch (error) {
    unstable_rethrow(error);
    const known = adminErrorResponse(error);
    if (known) return known;

    if (error instanceof BillingError) {
      return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: error.httpStatus });
    }

    if (error instanceof AsaasError) {
      return NextResponse.json(
        { status: "ERRO", mensagem: `Asaas: ${error.message}`, requestId: error.requestId },
        { status: 502 }
      );
    }

    console.error("[GenteSync][Admin] Falha na rota do painel:", error);
    const message = error instanceof Error ? error.message : "Erro no painel de administração.";
    return NextResponse.json({ status: "ERRO", mensagem: message }, { status: 500 });
  }
}
