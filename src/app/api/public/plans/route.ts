/**
 * =========================================================================================
 * ARQUIVO: src/app/api/public/plans/route.ts
 * CAMADA:  API Route Handler (Vitrine Pública de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET (público, sem login): cartões da vitrine (planos públicos à venda com as campanhas em
 * vigor), no formato `PlanCardView`. Para páginas ou integrações que não usam o Server Component
 * `PlansShowcase`. Não expõe planos privados, ids internos nem dados de clientes.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/public-catalog.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { loadPublicPlanCards } from "@/lib/billing/public-catalog";

export async function GET() {
  try {
    const plans = await loadPublicPlanCards();
    return NextResponse.json(
      { status: "SUCESSO", plans },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("[GenteSync][PublicPlans] Falha ao carregar a vitrine:", error);
    return NextResponse.json({ status: "ERRO", mensagem: "Planos indisponíveis no momento." }, { status: 500 });
  }
}
