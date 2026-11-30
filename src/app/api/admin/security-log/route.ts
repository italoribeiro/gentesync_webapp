/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/security-log/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Registro de Segurança)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { action: "mfa.enroll" | "mfa.unenroll", factorName }: registra na auditoria do painel o
 * cadastro ou a remoção de um autenticador (a operação em si é feita pelo Supabase Auth no
 * navegador). Exige administrador com MFA (`withPlatformAdmin`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/audit.ts`
 * - Consumido por: `admin/(painel)/security/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { recordAdminAction } from "@/lib/admin/audit";

const bodySchema = z.object({
  action: z.enum(["mfa.enroll", "mfa.unenroll"]),
  factorName: z.string().trim().min(1).max(60),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const { action, factorName } = bodySchema.parse(body);
    await recordAdminAction(admin, {
      action,
      targetType: "mfa_factor",
      targetId: factorName,
    });
    return { recorded: true };
  });
}
