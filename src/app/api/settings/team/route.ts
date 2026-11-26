/**
 * =========================================================================================
 * ARQUIVO: src/app/api/settings/team/route.ts
 * CAMADA:  API Route (Gestão de Equipe & Cadastro Direto RBAC)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * - GET: Lista membros vinculados à organização ativa.
 * - POST: Cria diretamente o login do colaborador (Operador DP, Visualizador ou Admin)
 *   com e-mail pré-confirmado via Admin API e vincula à organização (ou atualiza papel se
 *   já existir), registrando a ação em `audit_logs`.
 * - DELETE: Remove o vínculo do colaborador (protegendo o `owner` e o próprio usuário).
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação das rotas de gestão de equipe via RPC.
 * - [25/11/2026] v2.0.0: Adicionado cadastro direto pelo Master (Spec 2) e auditoria.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit-log";
import { validateDirectMemberInput } from "@/modules/team/team.domain";

async function resolveAdminContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Não autenticado.", status: 401 as const };
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!membership?.organization_id) {
    return { error: "Usuário sem organização vinculada.", status: 403 as const };
  }

  if (!hasPermission(membership.role, "team:manage")) {
    return {
      error: "Sem permissão para gerenciar a equipe.",
      status: 403 as const,
    };
  }

  return {
    supabase,
    userId: user.id,
    orgId: membership.organization_id as string,
  };
}

export async function GET() {
  const ctx = await resolveAdminContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const { data, error } = await ctx.supabase.rpc(
    "get_organization_members_with_email",
    { p_org_id: ctx.orgId }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    currentUserId: ctx.userId,
    members: data ?? [],
  });
}

export async function POST(request: NextRequest) {
  const ctx = await resolveAdminContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const body = await request.json();
  const validation = validateDirectMemberInput(body);

  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const { fullName, email, password, role } = validation.data;

  try {
    const adminSupabase = createAdminClient();

    // Tenta criar o usuário diretamente já confirmado (sem depender de SMTP)
    const { error: createError } = await adminSupabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    // Se o e-mail já existir no Auth, segue para vincular à organização via RPC
    if (
      createError &&
      !createError.message.toLowerCase().includes("already been registered")
    ) {
      return NextResponse.json({ error: createError.message }, { status: 400 });
    }

    // Vincula o usuário à organização com o perfil RBAC escolhido
    const { error: rpcError } = await ctx.supabase.rpc(
      "add_organization_member_by_email",
      {
        p_org_id: ctx.orgId,
        p_email: email,
        p_role: role,
      }
    );

    if (rpcError) {
      return NextResponse.json({ error: rpcError.message }, { status: 400 });
    }

    await recordAuditLog({
      organizationId: ctx.orgId,
      userId: ctx.userId,
      module: "team",
      action: "CREATE_OR_LINK_MEMBER",
      metadata: { targetEmail: email, role },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro ao cadastrar colaborador.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const ctx = await resolveAdminContext();
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const body = await request.json();
  const targetUserId = String(body?.userId ?? "").trim();

  if (!targetUserId) {
    return NextResponse.json(
      { error: "ID do usuário é obrigatório." },
      { status: 400 }
    );
  }

  const { error } = await ctx.supabase.rpc("remove_organization_member", {
    p_org_id: ctx.orgId,
    p_target_user_id: targetUserId,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await recordAuditLog({
    organizationId: ctx.orgId,
    userId: ctx.userId,
    module: "team",
    action: "REMOVE_MEMBER",
    metadata: { targetUserId },
  });

  return NextResponse.json({ ok: true });
}