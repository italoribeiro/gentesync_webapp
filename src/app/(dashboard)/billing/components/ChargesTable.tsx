/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/ChargesTable.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Tabela das cobranças esperadas da organização (competência, vencimento, valor e situação). A
 * situação usa o selo `StatusPill` com rótulo e tom definidos em `modules/billing/billing-labels.ts`.
 * Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/view-card.tsx`, `status-pill.tsx`, `modules/billing/billing-labels.ts`
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `billing/page.tsx`.
 * =========================================================================================
 */

import { ViewCard } from "@/components/view-card";
import { StatusPill } from "@/components/status-pill";
import { chargePresentation } from "@/modules/billing/billing-labels";
import type { BillingCharge } from "@/services/billing.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface ChargesTableProps {
  charges: BillingCharge[];
}

export function ChargesTable({ charges }: ChargesTableProps) {
  return (
    <ViewCard title="Cobranças" padding="none">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th className="px-5 py-3 font-semibold">Competência</th>
            <th className="px-5 py-3 font-semibold">Vencimento</th>
            <th className="px-5 py-3 font-semibold text-right">Valor</th>
            <th className="px-5 py-3 font-semibold">Situação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {charges.map((charge) => {
            const presentation = chargePresentation(charge.status);

            return (
              <tr key={charge.id}>
                <td className="px-5 py-3 text-slate-800">{charge.reference_period}</td>
                <td className="px-5 py-3 text-slate-600">
                  {charge.due_date
                    ? new Date(`${charge.due_date}T12:00:00`).toLocaleDateString("pt-BR")
                    : "-"}
                </td>
                <td className="px-5 py-3 text-right font-medium text-slate-900">
                  {formatCurrencyFromCents(charge.expected_amount_cents)}
                </td>
                <td className="px-5 py-3">
                  <StatusPill tone={presentation.tone} size="sm">
                    {presentation.label}
                  </StatusPill>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ViewCard>
  );
}
