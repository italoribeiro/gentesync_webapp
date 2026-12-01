/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/discounts/[discountId]/end/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Encerrar Desconto)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { reason? }: encerra o desconto hoje (as cobranças do próximo ciclo voltam ao preço de tabela).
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
import { endDiscount } from "@/lib/admin/commercial";

const idSchema = z.string().uuid();
const bodySchema = z.object({ reason: z.string().trim().max(500).optional() });

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; discountId: string }> }
) {
  const { id, discountId } = await context.params;
  const body = await request.json().catch(() => ({}));
  return withPlatformAdmin(async (admin) => {
    const { reason } = bodySchema.parse(body ?? {});
    return endDiscount(admin, idSchema.parse(id), idSchema.parse(discountId), reason || null);
  });
}