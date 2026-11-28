/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/layout.tsx
 * CAMADA:  Presentation / Subscription Guard Layout (Módulos de Agentes)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exige acesso ao módulo no servidor para acessar qualquer agente dentro de `/agents/*`:
 * assinatura em vigor ou carga grátis ainda não consumida. Caso contrário, redireciona
 * para `/billing`.
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do layout protetor de assinatura para agentes.
 * - [28/11/2026] v1.1.0: Passa a usar o acesso por módulo (carga grátis).
 * =========================================================================================
 */

import { Suspense } from "react";
import { requireModuleAccess } from "@/lib/subscription-guard";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

async function AgentsSubscriptionBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireModuleAccess(MODULE_SLUGS.COPARTICIPACAO);
  return <>{children}</>;
}

export default function AgentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-500">
          Validando assinatura do módulo...
        </div>
      }
    >
      <AgentsSubscriptionBoundary>{children}</AgentsSubscriptionBoundary>
    </Suspense>
  );
}