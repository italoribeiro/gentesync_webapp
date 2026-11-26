/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/layout.tsx
 * CAMADA:  Presentation / Shell Layout (Server Component + RBAC Guard)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.4.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Protege todas as rotas internas do Dashboard no servidor:
 * - Redireciona para `/login` se não houver sessão autenticada.
 * - Redireciona automaticamente para `/onboarding` se o usuário autenticado ainda não
 *   possuir vínculo com nenhuma organização cadastrada.
 * - Resolve papel RBAC e status de assinatura (`subscription_status`), injetando essas
 *   permissões no componente retrátil `DashboardSidebar`.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do layout multi-tenant com Sidebar dinâmica e RBAC.
 * - [24/11/2026] v1.1.0: Adicionado boundary <Suspense> para Next.js 16.
 * - [25/11/2026] v1.2.0: Refatorado para usar o menu lateral retrátil `DashboardSidebar`.
 * - [25/11/2026] v1.3.0: Adicionado controle de assinatura (`isSubscriptionActive`) para
 *   exibição de cadeados e redirecionamento para `/billing` em contas inativas.
 * - [26/11/2026] v1.4.0: Adicionado redirecionamento automático server-side para
 *   `/onboarding` quando o usuário autenticado ainda não possui organização vinculada.
 * =========================================================================================
 */

import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRoleMetadata, hasPermission } from "@/lib/rbac";
import { DashboardSidebar } from "@/components/dashboard-sidebar";

async function AuthenticatedDashboardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role, organizations(name, subscription_status)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  // Garante que qualquer conta nova sem empresa cadastrada conclua o onboarding empresarial
  if (!membership) {
    redirect("/onboarding");
  }

  const orgData = Array.isArray(membership.organizations)
    ? membership.organizations[0]
    : membership.organizations;

  if (!orgData) {
    redirect("/onboarding");
  }

  const role = membership.role ?? "viewer";
  const roleMeta = getRoleMetadata(role);
  const canConfigureRm = hasPermission(role, "rm:configure");
  const canManageTeam = hasPermission(role, "team:manage");

  const orgName = orgData.name ?? "Minha Organização";
  const isSubscriptionActive = orgData.subscription_status === "active";

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <DashboardSidebar
        orgName={orgName}
        userEmail={user.email ?? ""}
        roleLabel={roleMeta.label}
        canConfigureRm={canConfigureRm}
        canManageTeam={canManageTeam}
        isSubscriptionActive={isSubscriptionActive}
      />
      <main className="flex-1 overflow-y-auto p-6 md:p-8">{children}</main>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Carregando GenteSync...
        </div>
      }
    >
      <AuthenticatedDashboardShell>{children}</AuthenticatedDashboardShell>
    </Suspense>
  );
}