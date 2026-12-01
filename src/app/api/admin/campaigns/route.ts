/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/campaigns/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Campanhas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET: campanhas. POST { name, description?, kind, value, planCodes (nulo = todos), startsOn, endsOn,
 * audience, durationMonths, reason? }: cria a campanha (público "novas e atuais" aplica já aos clientes).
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
import { createCampaign, listCampaigns } from "@/lib/admin/campaigns";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const bodySchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  kind: z.enum(["percent", "fixed", "price"]),
  value: z.number().positive(),
  planCodes: z.array(z.string().min(1)).min(1).nullable(),
  startsOn: date,
  endsOn: date,
  audience: z.enum(["new", "new_and_existing"]),
  durationMonths: z.number().int().min(1).max(120),
  reason: z.string().trim().max(500).optional(),
});

export async function GET() {
  return withPlatformAdmin(() => listCampaigns());
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const input = bodySchema.parse(body);
    return createCampaign(admin, {
      ...input,
      value: input.kind === "percent" ? input.value : Math.round(input.value),
      description: input.description ?? null,
      reason: input.reason || null,
    });
  });
}