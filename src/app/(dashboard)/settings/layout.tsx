/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/settings/layout.tsx
 * CAMADA:  Presentation / Administrative & Subscription Guard Layout
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exige assinatura ativa (`requireActiveSubscription`) e permissão administrativa
 * (`rm:configure` ou `team:manage`) para qualquer rota dentro de `/settings/*`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do layout protetor RBAC com <Suspense>.
 * - [26/11/2026] v1.1.0: Adicionada verificação obrigatória de assinatura ativa.
 * =========================================================================================
 */

import { Suspense } from "react";
import { requireAnyPermission } from "@/lib/rbac-guard";
import { requireActiveSubscription } from "@/lib/subscription-guard";

async function AdminGuardBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireActiveSubscription();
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