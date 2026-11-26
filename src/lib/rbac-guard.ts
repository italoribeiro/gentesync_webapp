/**
 * =========================================================================================
 * ARQUIVO: src/lib/rbac-guard.ts
 * CAMADA:  Core Security / Server-Side RBAC Route Guard
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Centraliza a verificação de sessão, vínculo organizacional (multi-tenant) e permissões
 * RBAC diretamente no servidor (Server Components e Layouts). Caso o usuário não esteja
 * autenticado, redireciona para `/login`. Caso não possua a permissão exigida pela rota,
 * bloqueia a renderização e redireciona imediatamente para `/dashboard`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do guarda server-side reutilizável para rotas e módulos.
 * =========================================================================================
 */

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/rbac";

export type RbacPermission = Parameters<typeof hasPermission>[1];

export interface AuthorizedServerContext {
  userId: string;
  userEmail: string;
  organizationId: string;
  role: string;
}

/**
 * Valida sessão ativa e exige que o usuário possua ao menos uma das permissões informadas.
 * Redireciona no servidor antes da renderização caso o acesso não seja autorizado.
 */
export async function requireAnyPermission(
  permissions: RbacPermission[],
  redirectTo = "/dashboard"
): Promise<AuthorizedServerContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!membership?.organization_id) {
    redirect(redirectTo);
  }

  const role = membership.role ?? "viewer";
  const isAllowed = permissions.some((permission) =>
    hasPermission(role, permission)
  );

  if (!isAllowed) {
    redirect(redirectTo);
  }

  return {
    userId: user.id,
    userEmail: user.email ?? "",
    organizationId: membership.organization_id as string,
    role,
  };
}