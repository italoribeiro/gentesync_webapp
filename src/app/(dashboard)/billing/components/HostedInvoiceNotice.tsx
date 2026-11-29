"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/HostedInvoiceNotice.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Pagamento com cartão: explica que, por segurança, o cartão é digitado somente na página do
 * Asaas (os dados não passam pelo GenteSync) e abre a fatura hospedada em nova aba. A mesma
 * fatura também aceita Pix e boleto. Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/components/PaymentPanel.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { ExternalLink, ShieldCheck } from "lucide-react";
import { PAYMENT_METHOD_HINTS } from "@/modules/billing/billing-labels";

interface HostedInvoiceNoticeProps {
  invoiceUrl: string | null;
}

export function HostedInvoiceNotice({ invoiceUrl }: HostedInvoiceNoticeProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
        <p className="text-sm text-emerald-900">{PAYMENT_METHOD_HINTS.card}</p>
      </div>

      {invoiceUrl ? (
        <a
          href={invoiceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
        >
          <ExternalLink className="h-4 w-4" />
          Pagar com cartão no Asaas
        </a>
      ) : (
        <p className="text-xs text-slate-500">O link da fatura ficará disponível em instantes.</p>
      )}
    </div>
  );
}
