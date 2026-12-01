/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/free-load/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Carga Grátis Extra)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { maxLives, reason? }: libera mais uma carga gratuita com o limite de vidas escolhido.
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`). Auditado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/commercial.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { grantExtraFreeLoad } from "@/lib/admin/commercial";

const idSchema = z.string().uuid();
const bodySchema = z.object({
  maxLives: z.number().int().min(1).max(10_000_000),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const input = bodySchema.parse(body);
    return grantExtraFreeLoad(admin, idSchema.parse(id), { maxLives: input.maxLives, reason: input.reason || null });
  });
}