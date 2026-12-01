/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/campaigns/[id]/end/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Encerrar Campanha)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { reason? }: encerra a campanha agora (ofertas em curso seguem; as não iniciadas são canceladas).
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`). Alterações auditadas.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/campaigns.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { endCampaign } from "@/lib/admin/campaigns";

const idSchema = z.string().uuid();
const bodySchema = z.object({ reason: z.string().trim().max(500).optional() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  return withPlatformAdmin(async (admin) => {
    const { reason } = bodySchema.parse(body ?? {});
    return endCampaign(admin, idSchema.parse(id), reason || null);
  });
}