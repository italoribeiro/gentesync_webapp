/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/settings/layout.tsx
 * CAMADA:  Presentation / Administrative Guard Layout
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exige permissão administrativa (`rm:configure` ou `team:manage`) para qualquer rota
 * dentro de `/settings/*`. Conexão RM e Equipe NÃO dependem de assinatura: precisam estar
 * disponíveis antes da primeira carga (a auditoria exige a conexão RM configurada).
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do layout protetor RBAC com <Suspense>.
 * - [26/11/2026] v1.1.0: Adicionada verificação obrigatória de assinatura ativa.
 * - [28/11/2026] v1.2.0: Removida a exigência de assinatura (RM e Equipe são livres).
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