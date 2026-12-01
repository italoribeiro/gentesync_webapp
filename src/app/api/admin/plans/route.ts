/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/plans/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET ?archived=1: { plans, ranges } (planos, com os arquivados; faixas de funcionários). POST: cria um plano. PATCH { code, ...campos, reason? }:
 * altera; preço novo vale para as assinaturas atuais a partir do próximo ciclo.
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
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { createPlan, listEmployeeRanges, listPlansForAdmin, updatePlanAsAdmin } from "@/lib/admin/plans";
const planFields = {
  name: z.string().trim().min(3).max(120),
  priceCents: z.number().int().min(0).max(100_000_000),
  maxLives: z.number().int().positive().max(10_000_000).nullable(),
  checkoutEnabled: z.boolean(),
  isActive: z.boolean(),
  isPublic: z.boolean(),
  highlightLabel: z.string().trim().max(40).nullable(),
  description: z.string().trim().max(600).nullable(),
  features: z.array(z.string().trim().min(1).max(140)).max(12),
  employeeRangeCode: z.string().trim().max(40).nullable(),
};const createSchema = z.object({ ...planFields, code: z.string().trim().max(60).optional(), reason: z.string().trim().max(500).optional() });
const patchSchema = z
  .object({ code: z.string().min(1), reason: z.string().trim().max(500).optional() })
  .extend(Object.fromEntries(Object.entries(planFields).map(([key, schema]) => [key, schema.optional()])) as {
    [K in keyof typeof planFields]: z.ZodOptional<(typeof planFields)[K]>;
  });

export async function GET(request: Request) {
  const includeArchived = new URL(request.url).searchParams.get("archived") === "1";
  return withPlatformAdmin(async () => ({
    plans: await listPlansForAdmin(includeArchived),
    ranges: await listEmployeeRanges(),
  }));
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const { reason, ...input } = createSchema.parse(body);
    return createPlan(admin, input, reason || null);
  });
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const { code, reason, ...patch } = patchSchema.parse(body);
    return updatePlanAsAdmin(admin, code, patch, reason || null);
  });
}