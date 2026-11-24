/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/layout.tsx
 * CAMADA:  Presentation / Shell Layout (Server Component + RBAC Guard)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Protege todas as rotas internas do Dashboard no servidor. Carrega a organização ativa,
 * valida o papel RBAC do usuário e renderiza a barra lateral modular pronta para novos
 * agentes além da Coparticipação Unimed.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do layout multi-tenant com Sidebar dinâmica e RBAC.
 * - [24/11/2026] v1.1.0: Adicionado boundary <Suspense> para compatibilidade com
 *   Cache Components / Partial Prerendering do Next.js 16.
 * =========================================================================================
 */

import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HeartPulse, Settings, ShieldCheck, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getRoleMetadata, hasPermission } from "@/lib/rbac";

/**
 * Shell autenticado que acessa cookies/sessão no servidor dentro do boundary Suspense.
 */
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

  const role = membership?.role ?? "viewer";
  const roleMeta = getRoleMetadata(role);
  const canConfigureRm = hasPermission(role, "rm:configure");

  const orgData = Array.isArray(membership?.organizations)
    ? membership?.organizations[0]
    : membership?.organizations;
  const orgName = orgData?.name ?? "Minha Organização";

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar Modular Multi-Agentes */}
      <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col justify-between p-4 shrink-0">
        <div>
          <div className="flex items-center gap-2.5 px-2 py-3 mb-6">
            <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div className="overflow-hidden">
              <div className="font-bold text-sm tracking-tight">GenteSync</div>
              <div className="text-xs text-slate-400 truncate" title={orgName}>
                {orgName}
              </div>
            </div>
          </div>

          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-2 mb-2">
            Agentes Ativos
          </div>
          <nav className="space-y-1 mb-6">
            <Link
              href="/agents/unimed-copart"
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800 transition"
            >
              <HeartPulse className="h-4 w-4 text-emerald-400" />
              Coparticipação Unimed
            </Link>
          </nav>

          {canConfigureRm && (
            <>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-2 mb-2">
                Administração
              </div>
              <nav className="space-y-1">
                <Link
                  href="/settings/rm"
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800 transition"
                >
                  <Settings className="h-4 w-4 text-blue-400" />
                  Conexão TOTVS RM
                </Link>
              </nav>
            </>
          )}
        </div>

        <div className="border-t border-slate-800 pt-4 px-2">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 text-blue-400 shrink-0" />
            <span className="font-semibold">{roleMeta.label}</span>
          </div>
          <p className="text-[11px] text-slate-400 truncate mt-1">
            {user.email}
          </p>
        </div>
      </aside>

      {/* Conteúdo Principal */}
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