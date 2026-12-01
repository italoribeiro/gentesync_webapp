"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/CancelSubscriptionCard.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Caminho para o cliente cancelar a assinatura (decisão do usuário: o caminho deve existir; um
 * fluxo de retenção pode ser colocado aqui depois). Explica que o acesso continua até o fim do
 * período pago, pede o motivo (opcional, registrado) e pede confirmação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";

interface CancelSubscriptionCardProps {
  /** Último dia de acesso (texto pronto, ex.: "01/01/2027"). */
  accessUntilLabel: string | null;
  busy: boolean;
  onConfirm: (reason: string) => void;
}

export function CancelSubscriptionCard({ accessUntilLabel, busy, onConfirm }: CancelSubscriptionCardProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  if (!open) {
    return (
      <div className="text-right">
        <button type="button" onClick={() => setOpen(true)} className="text-xs text-slate-500 hover:text-red-700 hover:underline">
          Cancelar assinatura
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-red-200 bg-red-50/50 p-5 space-y-3">
      <p className="text-sm font-semibold text-red-900">Cancelar assinatura</p>
      <p className="text-sm text-slate-700">
        O cancelamento vale no fim do período já pago{accessUntilLabel ? ` (${accessUntilLabel})` : ""}. Até lá, você continua usando
        normalmente; depois, o agente fica bloqueado e o histórico segue disponível para consulta. Você pode desfazer o
        cancelamento até essa data.
      </p>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-600">Conte para a gente o motivo (opcional)</span>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={1000}
          rows={3}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm resize-none bg-white"
        />
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm">
          Manter assinatura
        </button>
        <button
          type="button"
          onClick={() => onConfirm(reason)}
          disabled={busy}
          className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold"
        >
          {busy ? "Cancelando..." : "Confirmar cancelamento"}
        </button>
      </div>
    </div>
  );
}
