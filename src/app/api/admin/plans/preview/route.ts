/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/plans/preview/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Prévia da Vitrine)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET: cartões da vitrine pública como o visitante vê agora (sem cache), para "Ver como o cliente vê".
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`). Alterações auditadas.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/plans.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { withPlatformAdmin } from "@/lib/admin/route";
import { loadPlanCardsPreview } from "@/lib/billing/public-catalog";

export async function GET() {
  return withPlatformAdmin(() => loadPlanCardsPreview());
}