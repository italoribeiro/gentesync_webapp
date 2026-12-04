"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/plans/components/PlanFormPanel.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Formulário de plano no painel lateral (criar ou editar): nome, preço, limite de vidas (vazio =
 * sem limite), selo de destaque, descrição, benefícios (um por linha), faixa sugerida e os
 * indicadores (à venda, venda pelo site, público). Mudança de preço em plano com assinantes pede
 * confirmação (vale a partir do próximo ciclo). Envia só os campos alterados na edição.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `components/side-panel.tsx`, `modules/admin/plan-rules.ts`
 * - Consumido por: `admin/(painel)/plans/components/PlansTab.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação (substitui o `PlanEditor`).
 * =========================================================================================
 */

import { useConfirm } from "@/components/confirm-dialog";
import { useState } from "react";
import { SidePanel } from "@/components/side-panel";
import { featuresFromText } from "@/modules/admin/plan-rules";
import type { AdminPlanView, PlanInput } from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface PlanFormPanelProps {
  /** Plano em edição; nulo = novo plano. */
  plan: AdminPlanView | null;
  ranges: { code: string; label: string }[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (input: PlanInput, changed: Partial<PlanInput>, reason: string) => void;
}

const field = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200";

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function inputToCents(text: string): number | null {
  const normalized = text.replace(/\./g, "").replace(",", ".").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

function Toggle({ label, help, checked, onChange }: { label: string; help: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 cursor-pointer hover:bg-slate-50">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-1" />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        <span className="block text-xs text-slate-500">{help}</span>
      </span>
    </label>
  );
}

export function PlanFormPanel({ plan, ranges, saving, onClose, onSubmit }: PlanFormPanelProps) {
  const confirm = useConfirm();
  const [name, setName] = useState(plan?.name ?? "");
  const [price, setPrice] = useState(plan ? centsToInput(plan.priceCents) : "");
  const [lives, setLives] = useState(plan?.maxLives === null || plan?.maxLives === undefined ? "" : String(plan.maxLives));
  const [highlight, setHighlight] = useState(plan?.highlightLabel ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [features, setFeatures] = useState((plan?.features ?? []).join("\n"));
  const [range, setRange] = useState(plan?.employeeRangeCode ?? "");
  const [isActive, setIsActive] = useState(plan?.isActive ?? false);
  const [checkoutEnabled, setCheckoutEnabled] = useState(plan?.checkoutEnabled ?? true);
  const [isPublic, setIsPublic] = useState(plan?.isPublic ?? true);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function handleSubmit() {
    setProblem(null);
    const cents = inputToCents(price);
    if (name.trim().length < 3) return setProblem("Dê um nome ao plano (mínimo 3 letras).");
    if (cents === null) return setProblem("Preço inválido (use 199,00).");
    const maxLives = lives.trim() === "" ? null : Number(lives);
    if (maxLives !== null && (!Number.isInteger(maxLives) || maxLives <= 0)) return setProblem("Limite de vidas inválido.");

    const input: PlanInput = {
      name: name.trim(),
      priceCents: cents,
      maxLives,
      checkoutEnabled,
      isActive,
      isPublic,
      highlightLabel: highlight.trim() || null,
      description: description.trim() || null,
      features: featuresFromText(features),
      employeeRangeCode: range || null,
    };

    const changed: Partial<PlanInput> = {};
    if (plan) {
      if (input.name !== plan.name) changed.name = input.name;
      if (input.priceCents !== plan.priceCents) changed.priceCents = input.priceCents;
      if (input.maxLives !== plan.maxLives) changed.maxLives = input.maxLives;
      if (input.checkoutEnabled !== plan.checkoutEnabled) changed.checkoutEnabled = input.checkoutEnabled;
      if (input.isActive !== plan.isActive) changed.isActive = input.isActive;
      if (input.isPublic !== plan.isPublic) changed.isPublic = input.isPublic;
      if (input.highlightLabel !== plan.highlightLabel) changed.highlightLabel = input.highlightLabel;
      if (input.description !== plan.description) changed.description = input.description;
      if (input.features.join("\n") !== plan.features.join("\n")) changed.features = input.features;
      if (input.employeeRangeCode !== plan.employeeRangeCode) changed.employeeRangeCode = input.employeeRangeCode;
      if (Object.keys(changed).length === 0) return setProblem("Nada foi alterado.");

      if (changed.priceCents !== undefined && plan.liveSubscriptions > 0) {
        const ok = await confirm({
          title: `Mudar o preço de ${formatCurrencyFromCents(plan.priceCents)} para ${formatCurrencyFromCents(cents)}?`,
          message:
            `Vale para as novas assinaturas e para as ${plan.liveSubscriptions} atual(is) a partir do próximo ciclo. ` +
            "Desconto em % acompanha o novo preço; desconto em R$ continua o mesmo valor.",
          tone: "warning",
        });
        if (!ok) return;
      }
    }

    onSubmit(input, changed, reason);
  }

  return (
    <SidePanel
      open
      title={plan ? `Editar plano` : "Novo plano"}
      description={plan ? `${plan.code} · ${plan.liveSubscriptions} assinatura(s)` : "O plano novo começa inativo se você não marcar \"À venda\"."}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
          >
            {saving ? "Salvando..." : plan ? "Salvar alterações" : "Criar plano"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {problem && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{problem}</p>}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">Nome</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className={field} placeholder="Ex.: Coparticipação · até 300 vidas" />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Preço mensal (R$)</span>
            <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" className={field} placeholder="199,00" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Limite de vidas</span>
            <input value={lives} onChange={(event) => setLives(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} placeholder="Vazio = sem limite" />
          </label>
        </div>

        <div className="space-y-2">
          <Toggle label="À venda" help="Desligado, o plano some da vitrine; quem já assina continua." checked={isActive} onChange={setIsActive} />
          <Toggle label="Assinatura pelo site" help="Desligado, o plano aparece como “sob consulta” (fale com o comercial)." checked={checkoutEnabled} onChange={setCheckoutEnabled} />
          <Toggle label="Público" help="Desligado (privado), só aparece para empresas liberadas na ficha do cliente." checked={isPublic} onChange={setIsPublic} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Selo de destaque</span>
            <input value={highlight} onChange={(event) => setHighlight(event.target.value)} maxLength={40} className={field} placeholder="Ex.: Mais escolhido" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Faixa sugerida</span>
            <select value={range} onChange={(event) => setRange(event.target.value)} className={field}>
              <option value="">Nenhuma</option>
              {ranges.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">Descrição (aparece no cartão do plano)</span>
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={600} rows={2} className={`${field} resize-none`} />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">Benefícios (um por linha, até 12)</span>
          <textarea value={features} onChange={(event) => setFeatures(event.target.value)} rows={4} className={`${field} resize-none`} placeholder={"Integração TOTVS RM\nAuditoria automática"} />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">Motivo (vai para a auditoria)</span>
          <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className={field} />
        </label>
      </div>
    </SidePanel>
  );
}
