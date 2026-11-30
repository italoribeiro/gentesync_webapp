/**
 * =========================================================================================
 * ARQUIVO: src/app/api/auth/permissions/route.ts
 * CAMADA:  API Route (Permissões RBAC da Sessão Ativa)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Retorna o papel RBAC e as flags de permissão (`canOperate`, `canConfigureRm`,
 * `canManageTeam`) do usuário autenticado para blindagem de botões de ação em telas
 * operacionais para perfis `viewer`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do endpoint de consulta de permissões RBAC.
 * =========================================================================================
 */

import { resolveActiveMembership } from "@/lib/supabase/membership";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/rbac";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const membership = await resolveActiveMembership(supabase, user.id);

  const role = membership?.role ?? "viewer";

  return NextResponse.json({
    role,
    canOperate: role !== "viewer",
    canConfigureRm: hasPermission(role, "rm:configure"),
    canManageTeam: hasPermission(role, "team:manage"),
  });
}