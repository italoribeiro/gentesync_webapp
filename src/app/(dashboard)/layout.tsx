/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/layout.tsx
 * CAMADA:  Presentation / Shell Layout (Server Component + RBAC Guard)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.7.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Protege todas as rotas internas do Dashboard no servidor:
 * - Redireciona para `/login` se não houver sessão autenticada.
 * - Redireciona automaticamente para `/onboarding` se o usuário autenticado ainda não
 *   possuir vínculo com nenhuma organização cadastrada.
 * - Resolve papel RBAC e o acesso por módulo (assinatura ou carga grátis), injetando os
 *   módulos bloqueados (cadeado) no componente retrátil `DashboardSidebar`.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do layout multi-tenant com Sidebar dinâmica e RBAC.
 * - [24/11/2026] v1.1.0: Adicionado boundary <Suspense> para Next.js 16.
 * - [25/11/2026] v1.2.0: Refatorado para usar o menu lateral retrátil `DashboardSidebar`.
 * - [25/11/2026] v1.3.0: Adicionado controle de assinatura (`isSubscriptionActive`) para
 *   exibição de cadeados e redirecionamento para `/billing` em contas inativas.
 * - [26/11/2026] v1.4.0: Adicionado redirecionamento automático server-side para
 *   `/onboarding` quando o usuário autenticado ainda não possui organização vinculada.
 * - [28/11/2026] v1.5.0: Cadeado por módulo (`loadModuleAccess`) no lugar do status global
 *   de assinatura da organização.
 * - [29/11/2026] v1.6.0: Administrador da plataforma sem empresa é levado ao `/admin`.
 * - [30/11/2026] v1.7.0: Empresa ativa por `resolveActiveMembership` e faixa "modo suporte".
 * =========================================================================================
 */

import { resolveActiveMembership } from "@/lib/supabase/membership";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRoleMetadata, hasPermission } from "@/lib/rbac";
import { DashboardSidebar } from "@/components/dashboard-sidebar";
import { loadModuleAccess } from "@/lib/subscription-guard";
import { isPlatformAdmin } from "@/lib/admin/guard";
import { SupportModeBanner } from "./components/SupportModeBanner";
import { PRODUCT_MODULES } from "@/modules/navigation/module-registry";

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

  const membership = await resolveActiveMembership(supabase, user.id);

  // Administrador da plataforma (sem empresa) vai para o painel de administração; qualquer outra
  // conta nova sem empresa cadastrada conclui o onboarding empresarial.
  if (!membership) {
    redirect((await isPlatformAdmin(user.id)) ? "/admin" : "/onboarding");
  }


  const role = membership.role ?? "viewer";
  const roleMeta = getRoleMetadata(role);
  const canConfigureRm = hasPermission(role, "rm:configure");
  const canManageTeam = hasPermission(role, "team:manage");
  const canManageBilling = hasPermission(role, "billing:manage");

  const orgName = membership.orgName ?? "Minha Organização";
  const moduleAccess = await Promise.all(
    PRODUCT_MODULES.map(async (module) => ({
      slug: module.slug,
      isLocked: (await loadModuleAccess(membership.organization_id as string, module.slug))
        .isLocked,
    }))
  );
  const lockedModules = moduleAccess.filter((m) => m.isLocked).map((m) => m.slug);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <DashboardSidebar
        orgName={orgName}
        userEmail={user.email ?? ""}
        roleLabel={roleMeta.label}
        canConfigureRm={canConfigureRm}
        canManageTeam={canManageTeam}
        canManageBilling={canManageBilling}
        lockedModules={lockedModules}
      />
      <main className="flex-1 overflow-y-auto">
        {membership.supportExpiresAt && (
          <SupportModeBanner orgName={orgName} expiresAt={membership.supportExpiresAt} />
        )}
        <div className="p-6 md:p-8">{children}</div>
      </main>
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