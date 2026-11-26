/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/layout.tsx
 * CAMADA:  Presentation / Subscription Guard Layout (Módulos de Agentes)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exige assinatura ativa no servidor para acessar qualquer agente dentro de `/agents/*`.
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do layout protetor de assinatura para agentes.
 * =========================================================================================
 */

import { Suspense } from "react";
import { requireActiveSubscription } from "@/lib/subscription-guard";

async function AgentsSubscriptionBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireActiveSubscription();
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