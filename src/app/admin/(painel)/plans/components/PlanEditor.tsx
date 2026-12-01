"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/plans/components/PlanEditor.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Edição de um plano: nome, preço mensal, limite de vidas (vazio = sem limite), checkout
 * (desligado = "sob consulta"), ativo e motivo. Mudança de preço pede confirmação explicando que
 * vale para as assinaturas atuais a partir do próximo ciclo. Envia só os campos alterados.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `admin/(painel)/plans/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { StatusPill } from "@/components/status-pill";
import type { AdminPlanView } from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

export interface PlanChanges {
  name?: string;
  priceCents?: number;
  maxLives?: number | null;
  checkoutEnabled?: boolean;
  isActive?: boolean;
}

interface PlanEditorProps {
  plan: AdminPlanView;
  saving: boolean;
  onSave: (changes: PlanChanges, reason: string) => void;
}

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function inputToCents(text: string): number | null {
  const normalized = text.replace(/\./g, "").replace(",", ".").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export function PlanEditor({ plan, saving, onSave }: PlanEditorProps) {
  const [name, setName] = useState(plan.name);
  const [price, setPrice] = useState(centsToInput(plan.priceCents));
  const [lives, setLives] = useState(plan.maxLives === null ? "" : String(plan.maxLives));
  const [checkout, setCheckout] = useState(plan.checkoutEnabled);
  const [active, setActive] = useState(plan.isActive);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function handleSave() {
    setProblem(null);
    const changes: PlanChanges = {};
    const cents = inputToCents(price);
    if (cents === null) return setProblem("Preço inválido (use 199,00).");
    const livesValue = lives.trim() === "" ? null : Number(lives);
    if (livesValue !== null && (!Number.isInteger(livesValue) || livesValue <= 0)) {
      return setProblem("Limite de vidas deve ser um número inteiro maior que zero, ou vazio (sem limite).");
    }

    if (name.trim() !== plan.name) changes.name = name.trim();
    if (cents !== plan.priceCents) changes.priceCents = cents;
    if (livesValue !== plan.maxLives) changes.maxLives = livesValue;
    if (checkout !== plan.checkoutEnabled) changes.checkoutEnabled = checkout;
    if (active !== plan.isActive) changes.isActive = active;

    if (Object.keys(changes).length === 0) return setProblem("Nada foi alterado.");

    if (changes.priceCents !== undefined) {
      const ok = window.confirm(
        `Mudar o preço de ${formatCurrencyFromCents(plan.priceCents)} para ${formatCurrencyFromCents(cents)}?\n\n` +
          `Vale para novas assinaturas e para as ${plan.liveSubscriptions} assinatura(s) atual(is) deste plano ` +
          "a partir do próximo ciclo. Desconto em % acompanha o novo preço; desconto em R$ continua o mesmo valor."
      );
      if (!ok) return;
    }

    onSave(changes, reason);
  }

  const field = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-slate-500">{plan.code}</span>
        {!plan.isActive && <StatusPill tone="neutral" size="sm">Inativo</StatusPill>}
        {!plan.checkoutEnabled && <StatusPill tone="warning" size="sm">Sob consulta</StatusPill>}
        <StatusPill tone="info" size="sm">{plan.liveSubscriptions} assinatura(s)</StatusPill>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <label className="md:col-span-2 space-y-1">
          <span className="text-xs text-slate-600">Nome</span>
          <input value={name} onChange={(event) => setName(event.target.value)} className={field} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-slate-600">Preço mensal (R$)</span>
          <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" className={field} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-slate-600">Limite de vidas (vazio = sem limite)</span>
          <input value={lives} onChange={(event) => setLives(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-6 text-sm text-slate-700">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={checkout} onChange={(event) => setCheckout(event.target.checked)} />
          Assinatura pelo site (desligado = sob consulta)
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
          Plano ativo (aparece para os clientes)
        </label>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-end">
        <label className="flex-1 space-y-1">
          <span className="text-xs text-slate-600">Motivo (vai para a auditoria)</span>
          <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className={field} />
        </label>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
        >
          {saving ? "Salvando..." : "Salvar"}
        </button>
      </div>

      {problem && <p className="text-xs text-red-700">{problem}</p>}
    </div>
  );
}
