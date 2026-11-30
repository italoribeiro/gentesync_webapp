/**
 * =========================================================================================
 * ARQUIVO: src/lib/supabase/membership.ts
 * CAMADA:  Core / Multi-tenant (Resolução da Empresa Ativa)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Escolhe a empresa em que o usuário está operando (todas as telas e rotas do sistema dos
 * clientes usam esta função):
 * - Usuário comum tem um único vínculo: é ele.
 * - Administrador da plataforma em "modo suporte" tem vínculos de suporte
 *   (`organization_members.support_expires_at`). Vale o da empresa indicada no cookie
 *   `gs_active_org` (cada navegador mantém a sua, então dois administradores no mesmo usuário
 *   podem atender empresas diferentes ao mesmo tempo); sem cookie válido, o mais recente.
 * - Vínculo de suporte só vale com MFA concluído na sessão (`aal2`) e dentro do prazo. O prazo
 *   também é imposto pelo banco (migration 008): vínculos vencidos nem aparecem na consulta.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabela: `organization_members` (migration 008)
 * - Consumido por: `lib/supabase/server.ts`, `lib/subscription-guard.ts`, `lib/rbac-guard.ts`,
 *   `app/(dashboard)/layout.tsx`, `api/auth/permissions`, `api/dashboard/summary`, `api/settings/team`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Cookie com a empresa em que o administrador está em modo suporte. */
export const ACTIVE_ORG_COOKIE = "gs_active_org";

export interface ActiveMembership {
  organization_id: string;
  role: string;
  orgName: string | null;
  /** Preenchido quando é um vínculo de suporte do painel de administração. */
  supportExpiresAt: string | null;
}

interface MembershipRow {
  organization_id: string;
  role: string;
  support_expires_at: string | null;
  created_at: string;
  organizations: { name: string | null } | { name: string | null }[] | null;
}

/**
 * Vínculo ativo do usuário (nulo quando não há nenhum válido).
 *
 * @param supabase Client do usuário (as políticas de RLS já escondem vínculos vencidos)
 */
export async function resolveActiveMembership(
  supabase: SupabaseClient,
  userId: string
): Promise<ActiveMembership | null> {
  const { data, error } = await supabase
    .from("organization_members")
    .select("organization_id, role, support_expires_at, created_at, organizations(name)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  let rows = (data ?? []) as MembershipRow[];
  const regular = rows.filter((row) => !row.support_expires_at);

  if (regular.length !== rows.length) {
    // Há vínculo de suporte: só vale com MFA concluído nesta sessão.
    const { data: claimsData } = await supabase.auth.getClaims();
    const hasMfa = claimsData?.claims?.aal === "aal2";
    if (!hasMfa) rows = regular;
  }

  if (rows.length === 0) return null;

  const cookieStore = await cookies();
  const preferred = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  const chosen =
    rows.find((row) => row.organization_id === preferred) ??
    regular[0] ??
    rows[0];

  const org = Array.isArray(chosen.organizations) ? chosen.organizations[0] : chosen.organizations;

  return {
    organization_id: chosen.organization_id,
    role: chosen.role,
    orgName: org?.name ?? null,
    supportExpiresAt: chosen.support_expires_at,
  };
}
