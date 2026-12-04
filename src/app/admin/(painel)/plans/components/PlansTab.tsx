"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/plans/components/PlansTab.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aba "Planos": tabela compacta, uma linha por plano (ordem, nome, vidas, preço, situação,
 * vitrine, site, assinantes) com ações na linha: editar (painel lateral), colocar/tirar da venda,
 * subir/descer, duplicar, arquivar/restaurar e excluir (só plano nunca usado). Filtro "mostrar
 * arquivados" e "Ver como o cliente vê" (prévia da vitrine pública com a grade compartilhada).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `PlanFormPanel.tsx`, `components/plans/plan-grid.tsx`
 * - Consumido por: `admin/(painel)/plans/page.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useConfirm } from "@/components/confirm-dialog";
import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, Pencil, Plus } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { SidePanel } from "@/components/side-panel";
import { StatusPill } from "@/components/status-pill";
import { PlanGrid } from "@/components/plans/plan-grid";
import { planSituationPresentation } from "@/modules/admin/admin-labels";
import { planSituation } from "@/modules/admin/plan-rules";
import {
  createAdminPlan,
  deleteAdminPlan,
  fetchAdminPlans,
  fetchPlanPreview,
  runAdminPlanAction,
  saveAdminPlan,
  type AdminPlanView,
  type PlanCardView,
  type PlanInput,
} from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";
import { useAdminData } from "../../use-admin-data";
import { PlanFormPanel } from "./PlanFormPanel";

const iconButton = "rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30";

export function PlansTab() {
  const confirm = useConfirm();
  const [showArchived, setShowArchived] = useState(false);
  const { data, error, loading, reload } = useAdminData(() => fetchAdminPlans(showArchived), String(showArchived));
  const [editing, setEditing] = useState<AdminPlanView | "new" | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<PlanCardView[] | null>(null);

  const plans = data?.plans ?? [];
  const activeOrder = plans.filter((plan) => !plan.archivedAt);

  async function act(code: string, action: () => Promise<unknown>, success: string) {
    setBusyCode(code);
    setNotice(null);
    try {
      await action();
      setNotice({ ok: true, text: success });
      reload();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha na operação." });
    } finally {
      setBusyCode(null);
    }
  }

  async function handleSubmit(input: PlanInput, changed: Partial<PlanInput>, reason: string) {
    setSaving(true);
    setNotice(null);
    try {
      if (editing === "new") {
        const created = await createAdminPlan(input, reason);
        setNotice({ ok: true, text: `Plano "${created.name}" criado (${created.code}).` });
      } else if (editing) {
        const { priceReport } = await saveAdminPlan(editing.code, changed, reason);
        const parts = ["Plano salvo."];
        if (priceReport) {
          parts.push(
            `${priceReport.updatedSubscriptions} assinatura(s) com o novo preço a partir do próximo ciclo`,
            `${priceReport.updatedCharges} cobrança(s) já gerada(s) ajustada(s)`
          );
          if (priceReport.failures.length > 0) parts.push(`${priceReport.failures.length} falha(s)`);
        }
        setNotice({ ok: !priceReport || priceReport.failures.length === 0, text: parts.join(" · ") });
      }
      setEditing(null);
      reload();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha ao salvar o plano." });
    } finally {
      setSaving(false);
    }
  }

  async function openPreview() {
    try {
      setPreview(await fetchPlanPreview());
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha ao carregar a prévia." });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
          Mostrar arquivados
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={openPreview} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm">
            <Eye className="h-4 w-4" />
            Ver como o cliente vê
          </button>
          <button type="button" onClick={() => setEditing("new")} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold">
            <Plus className="h-4 w-4" />
            Novo plano
          </button>
        </div>
      </div>

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && <AlertBanner variant={notice.ok ? "success" : "warning"}>{notice.text}</AlertBanner>}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 w-16">Ordem</th>
              <th className="px-3 py-2">Plano</th>
              <th className="px-3 py-2 text-right">Vidas</th>
              <th className="px-3 py-2 text-right">Preço</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2">Vitrine</th>
              <th className="px-3 py-2 text-right">Assinantes</th>
              <th className="px-3 py-2 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !data && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-slate-500">Carregando...</td>
              </tr>
            )}
            {data && plans.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-slate-500">Nenhum plano. Crie o primeiro em “Novo plano”.</td>
              </tr>
            )}
            {plans.map((plan) => {
              const situation = planSituationPresentation(planSituation(plan));
              const position = activeOrder.findIndex((item) => item.code === plan.code);
              const busy = busyCode === plan.code;
              return (
                <tr key={plan.code} className={`${plan.archivedAt ? "bg-slate-50/60 text-slate-500" : ""} hover:bg-slate-50`}>
                  <td className="px-3 py-2">
                    {!plan.archivedAt && (
                      <div className="flex">
                        <button type="button" aria-label="Subir" disabled={busy || position <= 0} onClick={() => act(plan.code, () => runAdminPlanAction(plan.code, "move", { direction: "up" }), "Ordem atualizada.")} className={iconButton}>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" aria-label="Descer" disabled={busy || position === activeOrder.length - 1} onClick={() => act(plan.code, () => runAdminPlanAction(plan.code, "move", { direction: "down" }), "Ordem atualizada.")} className={iconButton}>
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => setEditing(plan)} className="text-left">
                      <span className="font-medium text-slate-900 hover:underline">{plan.name}</span>
                      {plan.highlightLabel && <span className="ml-2 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white">{plan.highlightLabel}</span>}
                      <span className="block font-mono text-[11px] text-slate-400">{plan.code}</span>
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{plan.maxLives === null ? "Sem limite" : plan.maxLives.toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {plan.checkoutEnabled ? formatCurrencyFromCents(plan.priceCents) : <span className="text-slate-500">Sob consulta</span>}
                  </td>
                  <td className="px-3 py-2">
                    <StatusPill tone={situation.tone} size="sm">{situation.label}</StatusPill>
                  </td>
                  <td className="px-3 py-2">
                    <StatusPill tone={plan.isPublic ? "info" : "warning"} size="sm">
                      {plan.isPublic ? "Público" : `Privado · ${plan.assignedCompanies}`}
                    </StatusPill>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{plan.liveSubscriptions}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end items-center gap-1 whitespace-nowrap">
                      {!plan.archivedAt && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => act(plan.code, () => saveAdminPlan(plan.code, { isActive: !plan.isActive }, ""), plan.isActive ? "Plano retirado da venda." : "Plano colocado à venda.")}
                          className={`rounded-md px-2 py-1 text-xs font-medium ${plan.isActive ? "text-slate-600 hover:bg-slate-100" : "text-emerald-700 hover:bg-emerald-50"}`}
                        >
                          {plan.isActive ? "Tirar da venda" : "Pôr à venda"}
                        </button>
                      )}
                      <button type="button" aria-label="Editar" title="Editar" disabled={busy} onClick={() => setEditing(plan)} className={iconButton}>
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" aria-label="Duplicar" title="Duplicar" disabled={busy} onClick={() => act(plan.code, () => runAdminPlanAction(plan.code, "duplicate"), "Plano duplicado (cópia fora da venda).")} className={iconButton}>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {plan.archivedAt ? (
                        <button type="button" disabled={busy} onClick={() => act(plan.code, () => runAdminPlanAction(plan.code, "restore"), "Plano restaurado (fora da venda).")} className="rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-100">
                          Restaurar
                        </button>
                      ) : plan.inUse ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (await confirm({ title: `Arquivar "${plan.name}"?`, message: "Ele sai da venda; quem assina continua normalmente.", tone: "warning" })) {
                              void act(plan.code, () => runAdminPlanAction(plan.code, "archive"), "Plano arquivado.");
                            }
                          }}
                          className="rounded-md px-2 py-1 text-xs text-amber-700 hover:bg-amber-50"
                        >
                          Arquivar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (await confirm({ title: `Excluir "${plan.name}"?`, message: "Ele nunca foi usado; a exclusão não pode ser desfeita.", tone: "danger" })) {
                              void act(plan.code, () => deleteAdminPlan(plan.code), "Plano excluído.");
                            }
                          }}
                          className="rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                        >
                          Excluir
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-500">
        Preço novo vale para as assinaturas atuais a partir do próximo ciclo. Plano já usado não pode ser excluído: arquive.
        Plano privado é liberado para empresas na ficha do cliente.
      </p>

      {editing && (
        <PlanFormPanel
          key={editing === "new" ? "new" : editing.code}
          plan={editing === "new" ? null : editing}
          ranges={data?.ranges ?? []}
          saving={saving}
          onClose={() => setEditing(null)}
          onSubmit={handleSubmit}
        />
      )}

      <SidePanel
        open={preview !== null}
        width="xl"
        title="Como o cliente vê"
        description="Vitrine pública (home do site): planos públicos à venda, com as campanhas em vigor. Planos privados não aparecem aqui."
        onClose={() => setPreview(null)}
      >
        <PlanGrid plans={preview ?? []} mode="cta" ctaHrefTemplate="#" />
      </SidePanel>
    </div>
  );
}
