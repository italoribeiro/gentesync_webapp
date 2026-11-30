/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/plans/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Planos e Preços)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET: planos do módulo. PATCH { code, name?, priceCents?, maxLives?, checkoutEnabled?, isActive?, reason? }:
 * altera um plano; o novo preço vale para as assinaturas atuais a partir do próximo ciclo (auditado).
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/*`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { listPlansForAdmin, updatePlanAsAdmin } from "@/lib/admin/plans";

const patchSchema = z.object({
  code: z.string().min(1),
  name: z.string().trim().min(3).max(120).optional(),
  priceCents: z.number().int().min(0).max(100_000_000).optional(),
  maxLives: z.number().int().positive().max(10_000_000).nullable().optional(),
  checkoutEnabled: z.boolean().optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function GET() {
  return withPlatformAdmin(() => listPlansForAdmin());
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const { code, reason, ...patch } = patchSchema.parse(body);
    return updatePlanAsAdmin(admin, code, patch, reason || null);
  });
}