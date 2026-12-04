"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/PlanChangeConfirm.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Confirmação da troca de plano com a prévia calculada no servidor: de/para, quando vale e, no
 * upgrade, o valor da diferença proporcional que será cobrada agora. O cliente confirma ou volta.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { ArrowRight } from "lucide-react";
import { ViewCard } from "@/components/view-card";
import type { PlanChangePreview } from "@/services/billing.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface PlanChangeConfirmProps {
  preview: PlanChangePreview;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TITLE: Record<PlanChangePreview["kind"], string> = {
  upgrade: "Confirmar upgrade de plano",
  downgrade: "Confirmar mudança para um plano menor",
  lateral: "Confirmar troca de plano",
};

export function PlanChangeConfirm({ preview, busy, onConfirm, onCancel }: PlanChangeConfirmProps) {
  return (
    <ViewCard padding="lg" title={TITLE[preview.kind]}>
      <div className="space-y-4">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
          {preview.fromPlan?.name ?? "Sem plano"}
          <ArrowRight className="h-4 w-4 text-slate-400" />
          {preview.toPlan.name}
        </p>
        <p className="text-sm text-slate-600">{preview.message}</p>
        {preview.prorationCents > 0 && (
          <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
            Cobrança agora: <strong>{formatCurrencyFromCents(preview.prorationCents)}</strong> ({preview.remainingDays} de{" "}
            {preview.cycleDays} dias restantes). Você paga por Pix, boleto ou cartão logo abaixo.
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
            Voltar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
          >
            {busy ? "Aguarde..." : preview.mode === "next_cycle" ? "Agendar mudança" : "Confirmar troca"}
          </button>
        </div>
      </div>
    </ViewCard>
  );
}
