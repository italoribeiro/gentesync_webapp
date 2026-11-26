/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/settings/layout.tsx
 * CAMADA:  Presentation / Administrative Route Guard Layout (Server Component)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Intercepta no servidor qualquer acesso direto via URL às rotas administrativas
 * (`/settings/*`), exigindo permissão `rm:configure` ou `team:manage` (`owner` ou `admin`).
 * Usuários com papel `operator` ou `viewer` são redirecionados para `/dashboard`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do layout protetor com boundary <Suspense> para Next.js 16.
 * =========================================================================================
 */

import { Suspense } from "react";
import { requireAnyPermission } from "@/lib/rbac-guard";

async function AdminGuardBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAnyPermission(["rm:configure", "team:manage"], "/dashboard");
  return <>{children}</>;
}

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-500">
          Validando permissões administrativas...
        </div>
      }
    >
      <AdminGuardBoundary>{children}</AdminGuardBoundary>
    </Suspense>
  );
}