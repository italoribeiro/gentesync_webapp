/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/support.ts
 * CAMADA:  Core / Administração (Modo Suporte: Entrar no Sistema do Cliente)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * O administrador entra no sistema de qualquer cliente quando quiser, sem pedir autorização
 * (decisão do usuário), como PROPRIETÁRIO, por 2 horas:
 * - Entrar: cria (ou renova por mais 2 horas) o vínculo de suporte em `organization_members`
 *   (`support_expires_at`), grava o cookie da empresa ativa e registra na auditoria.
 * - Sair: apaga o vínculo de suporte, limpa o cookie e registra na auditoria.
 * - Vencido o prazo, o banco deixa de reconhecer o vínculo (migration 008) e o administrador volta
 *   ao painel; basta entrar de novo. Vínculos vencidos do administrador são apagados na próxima
 *   entrada ou saída.
 * O cliente não vê o vínculo de suporte na tela de Equipe.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `lib/supabase/membership.ts` (cookie), `lib/admin/audit.ts`
 * - Consumido por: `api/admin/clients/[id]/support`, `api/support/exit`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { io } from "next/cache";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { ACTIVE_ORG_COOKIE } from "@/lib/supabase/membership";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";

/** Duração de cada entrada no modo suporte. */
export const SUPPORT_SESSION_MINUTES = 120;

/** Papel do administrador dentro do sistema do cliente. */
const SUPPORT_ROLE = "owner";

async function setActiveOrgCookie(organizationId: string | null): Promise<void> {
  const store = await cookies();
  if (!organizationId) {
    store.delete(ACTIVE_ORG_COOKIE);
    return;
  }
  store.set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SUPPORT_SESSION_MINUTES * 60,
  });
}

async function purgeExpiredSupport(userId: string, nowIso: string): Promise<void> {
  await createAdminClient()
    .from("organization_members")
    .delete()
    .eq("user_id", userId)
    .not("support_expires_at", "is", null)
    .lte("support_expires_at", nowIso);
}

/**
 * Entra (ou renova a entrada) no sistema do cliente.
 *
 * @throws {BillingError} 404 quando a empresa não existe
 */
export async function enterSupportMode(
  admin: PlatformAdminContext,
  organizationId: string
): Promise<{ expiresAt: string | null; organizationName: string }> {
  const client = createAdminClient();
  await io();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SUPPORT_SESSION_MINUTES * 60 * 1000).toISOString();

  const { data: org, error } = await client
    .from("organizations")
    .select("id, name")
    .eq("id", organizationId)
    .maybeSingle();

  if (error) throw error;
  if (!org) throw new BillingError("Empresa não encontrada.", 404);

  await purgeExpiredSupport(admin.userId, now.toISOString());

  const { data: existing, error: readError } = await client
    .from("organization_members")
    .select("role, support_expires_at")
    .eq("organization_id", organizationId)
    .eq("user_id", admin.userId)
    .maybeSingle();

  if (readError) throw readError;

  // Vínculo comum (o administrador já é membro de verdade): não vira vínculo de suporte.
  const isRegularMember = Boolean(existing) && !existing?.support_expires_at;

  if (!isRegularMember) {
    const { error: upsertError } = await client.from("organization_members").upsert(
      {
        organization_id: organizationId,
        user_id: admin.userId,
        role: SUPPORT_ROLE,
        support_expires_at: expiresAt,
      },
      { onConflict: "organization_id,user_id" }
    );
    if (upsertError) throw upsertError;
  }

  await setActiveOrgCookie(organizationId);

  await recordAdminAction(admin, {
    action: existing?.support_expires_at ? "support.renew" : "support.enter",
    targetType: "organization",
    targetId: organizationId,
    organizationId,
    after: { role: SUPPORT_ROLE, expiresAt: isRegularMember ? null : expiresAt },
  });

  return { expiresAt: isRegularMember ? null : expiresAt, organizationName: org.name as string };
}

/**
 * Sai do modo suporte na empresa ativa (cookie) e devolve para onde ir.
 */
export async function exitSupportMode(admin: PlatformAdminContext): Promise<{ redirectTo: string }> {
  const store = await cookies();
  const organizationId = store.get(ACTIVE_ORG_COOKIE)?.value ?? null;
  await io();

  if (organizationId) {
    const { error } = await createAdminClient()
      .from("organization_members")
      .delete()
      .eq("organization_id", organizationId)
      .eq("user_id", admin.userId)
      .not("support_expires_at", "is", null);
    if (error) throw error;

    await recordAdminAction(admin, {
      action: "support.exit",
      targetType: "organization",
      targetId: organizationId,
      organizationId,
    });
  }

  await purgeExpiredSupport(admin.userId, new Date().toISOString());
  await setActiveOrgCookie(null);

  return { redirectTo: organizationId ? `/admin/clients/${organizationId}` : "/admin/clients" };
}
