/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/plans/[code]/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Ações do Plano)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { action: "duplicate" | "move" | "archive" | "restore", direction?, reason? }: duplica, move na
 * ordem, arquiva ou restaura. DELETE ?reason=: exclui (só plano nunca usado).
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
import { deletePlan, duplicatePlan, movePlan, setPlanArchived } from "@/lib/admin/plans";

const actionSchema = z.object({
  action: z.enum(["duplicate", "move", "archive", "restore"]),
  direction: z.enum(["up", "down"]).optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const input = actionSchema.parse(body);
    if (input.action === "duplicate") return duplicatePlan(admin, code);
    if (input.action === "move") {
      await movePlan(admin, code, input.direction ?? "up");
      return { moved: true };
    }
    return setPlanArchived(admin, code, input.action === "archive", input.reason || null);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const reason = new URL(request.url).searchParams.get("reason");
  return withPlatformAdmin(async (admin) => {
    await deletePlan(admin, code, reason);
    return { deleted: true };
  });
}