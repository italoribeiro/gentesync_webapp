/**
 * =========================================================================================
 * ARQUIVO: src/app/api/settings/team/route.ts
 * CAMADA:  API Route (Gestão de Equipe & RBAC)
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/rbac";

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
  const email = String(body?.email ?? "").trim();
  const role = String(body?.role ?? "operator").trim();

  if (!email) {
    return NextResponse.json(
      { error: "Informe o e-mail do usuário." },
      { status: 400 }
    );
  }

  const { error } = await ctx.supabase.rpc(
    "add_organization_member_by_email",
    {
      p_org_id: ctx.orgId,
      p_email: email,
      p_role: role,
    }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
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

  return NextResponse.json({ ok: true });
}