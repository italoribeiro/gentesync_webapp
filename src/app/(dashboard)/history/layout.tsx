/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/history/layout.tsx
 * CAMADA:  Presentation / Subscription Guard Layout (Histórico de Cargas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exige assinatura ativa no servidor para acessar `/history`.
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do layout protetor de assinatura para histórico.
 * =========================================================================================
 */

import { Suspense } from "react";
import { requireActiveSubscription } from "@/lib/subscription-guard";

async function HistorySubscriptionBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireActiveSubscription();
  return <>{children}</>;
}

export default function HistoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-500">
          Validando assinatura...
        </div>
      }
    >
      <HistorySubscriptionBoundary>{children}</HistorySubscriptionBoundary>
    </Suspense>
  );
}