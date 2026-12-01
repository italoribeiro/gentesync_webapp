"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/clients/components/ClientPlanChangeCard.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Troca de plano do cliente pelo painel, em 3 modos: pelas regras do cliente (upgrade agora com
 * a diferença proporcional; downgrade no próximo ciclo), imediata sem cobrança, ou no próximo
 * ciclo. Primeiro mostra a prévia calculada no servidor; depois confirma. Mostra o agendamento
 * pendente (com "Desistir"), o cancelamento pedido pelo cliente (com o motivo) e o histórico.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `components/view-card.tsx`
 * - Consumido por: `admin/(painel)/clients/[id]/page.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import { formatDate, formatDateTime } from "@/modules/admin/admin-labels";
import {
  cancelClientPlanChange,
  changeClientPlan,
  type AdminClientDetail,
  type AdminPlanChangeMode,
} from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface ClientPlanChangeCardProps {
  clientId: string;
  commercial: AdminClientDetail["commercial"];
  onChanged: (message: { ok: boolean; text: string }) => void;
}

const field = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm";

const MODE_LABEL: Record<AdminPlanChangeMode, string> = {
  customer_rules: "Regras do cliente (upgrade agora com diferença; downgrade no próximo ciclo)",
  immediate_free: "Imediata, sem cobrança",
  next_cycle: "No próximo ciclo",
};

const KIND_LABEL: Record<string, string> = { upgrade: "Upgrade", downgrade: "Downgrade", lateral: "Mesmo preço" };
const STATUS_TONE: Record<string, "success" | "info" | "neutral"> = { applied: "success", scheduled: "info", canceled: "neutral" };
const STATUS_LABEL: Record<string, string> = { applied: "Aplicada", scheduled: "Agendada", canceled: "Cancelada" };

export function ClientPlanChangeCard({ clientId, commercial, onChanged }: ClientPlanChangeCardProps) {
  const options = commercial.plans.filter((plan) => !plan.archived && plan.code !== commercial.currentPlanCode);
  const [planCode, setPlanCode] = useState(options[0]?.code ?? "");
  const [mode, setMode] = useState<AdminPlanChangeMode>("customer_rules");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    try {
      onChanged({ ok: true, text: await action() });
      setPreview(null);
    } catch (err) {
      onChanged({ ok: false, text: err instanceof Error ? err.message : "Falha na troca de plano." });
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    setBusy(true);
    try {
      const result = await changeClientPlan(clientId, { planCode, mode, preview: true });
      setPreview(result.message);
    } catch (err) {
      setPreview(null);
      onChanged({ ok: false, text: err instanceof Error ? err.message : "Falha ao calcular a troca." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <ViewCard title="Trocar plano" description={`Plano atual: ${commercial.plans.find((plan) => plan.code === commercial.currentPlanCode)?.name ?? "nenhum"}`}>
      <div className="space-y-4">
        {commercial.cancellation && (
          <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            Cliente pediu o cancelamento em {formatDateTime(commercial.cancellation.requestedAt)}
            {commercial.cancellation.reason ? `. Motivo: “${commercial.cancellation.reason}”` : " (sem motivo informado)"}.
          </p>
        )}

        {commercial.pendingPlanChange && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-900">
            <span>
              Agendado: {commercial.pendingPlanChange.planName} em {formatDate(commercial.pendingPlanChange.effectiveOn)}.
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(async () => {
                await cancelClientPlanChange(clientId);
                return "Agendamento de troca de plano cancelado.";
              })}
              className="text-xs font-semibold underline"
            >
              Desistir
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-xs text-slate-600">Novo plano</span>
            <select value={planCode} onChange={(event) => { setPlanCode(event.target.value); setPreview(null); }} className={field}>
              {options.map((plan) => (
                <option key={plan.code} value={plan.code}>
                  {plan.name} · {formatCurrencyFromCents(plan.priceCents)}
                  {plan.isPublic ? "" : " (privado)"}
                  {plan.isActive ? "" : " (fora da venda)"}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-xs text-slate-600">Como</span>
            <select value={mode} onChange={(event) => { setMode(event.target.value as AdminPlanChangeMode); setPreview(null); }} className={field}>
              {(Object.keys(MODE_LABEL) as AdminPlanChangeMode[]).map((key) => (
                <option key={key} value={key}>{MODE_LABEL[key]}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs text-slate-600">Motivo (vai para a auditoria)</span>
          <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className={field} />
        </label>

        {preview && <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-sm text-slate-700">{preview}</p>}

        <div className="flex justify-end gap-2">
          {!preview ? (
            <button type="button" onClick={handlePreview} disabled={busy || !planCode} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold disabled:opacity-60">
              {busy ? "Calculando..." : "Ver prévia"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(async () => {
                const result = await changeClientPlan(clientId, { planCode, mode, reason: reason || undefined });
                return `Troca registrada: ${result.toPlan.name}${result.prorationCents > 0 ? `, diferença de ${formatCurrencyFromCents(result.prorationCents)} cobrada` : ""}.`;
              })}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {busy ? "Aplicando..." : "Confirmar troca"}
            </button>
          )}
        </div>

        {commercial.planChanges.length > 0 && (
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <DataTable
              columns={[
                { header: "Quando", render: (row) => formatDateTime(row.createdAt) },
                { header: "De → Para", render: (row) => `${row.from} → ${row.to}` },
                { header: "Tipo", render: (row) => `${KIND_LABEL[row.kind] ?? row.kind}${row.origin === "admin" ? " (painel)" : ""}` },
                { header: "Vale em", render: (row) => formatDate(row.effectiveOn) },
                { header: "Diferença", align: "right", render: (row) => (row.prorationCents > 0 ? formatCurrencyFromCents(row.prorationCents) : "—") },
                { header: "Situação", render: (row) => <StatusPill tone={STATUS_TONE[row.status] ?? "neutral"} size="sm">{STATUS_LABEL[row.status] ?? row.status}</StatusPill> },
              ]}
              rows={commercial.planChanges}
              rowKey={(row) => row.id}
            />
          </div>
        )}
      </div>
    </ViewCard>
  );
}
