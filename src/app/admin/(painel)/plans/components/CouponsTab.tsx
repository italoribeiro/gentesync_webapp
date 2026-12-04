"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/plans/components/CouponsTab.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aba "Cupons": tabela (código, desconto, planos, validade, usos/limite, situação) com pausar,
 * reativar, copiar link de divulgação (`/billing?cupom=CODIGO`) e excluir (só nunca usado); e o
 * formulário de novo cupom no painel lateral. Cupom vale só na primeira assinatura, um uso por
 * empresa; com campanha, vale o maior desconto. Regras no servidor (`lib/admin/coupons.ts`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `components/side-panel.tsx`
 * - Consumido por: `admin/(painel)/plans/page.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useConfirm } from "@/components/confirm-dialog";
import { useState } from "react";
import { Link2, Plus } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { SidePanel } from "@/components/side-panel";
import { StatusPill } from "@/components/status-pill";
import { couponSituationPresentation, formatDate } from "@/modules/admin/admin-labels";
import { couponOfferLabel } from "@/modules/billing/coupons";
import {
  createAdminCoupon,
  deleteAdminCoupon,
  fetchAdminCoupons,
  fetchAdminPlans,
  setAdminCouponActive,
  type AdminCouponView,
} from "@/services/admin.service";
import { useAdminData } from "../../use-admin-data";

const field = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200";

function parseMoney(text: string): number | null {
  const normalized = text.replace(/\./g, "").replace(",", ".").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export function CouponsTab() {
  const { data, error, loading, reload } = useAdminData(fetchAdminCoupons);
  const plans = useAdminData(() => fetchAdminPlans(false));
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [allPlans, setAllPlans] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [months, setMonths] = useState("");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const salePlans = (plans.data?.plans ?? []).filter((plan) => plan.checkoutEnabled);

  async function run(action: () => Promise<unknown>, success: string) {
    setNotice(null);
    try {
      await action();
      setNotice({ ok: true, text: success });
      reload();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha na operação." });
    }
  }

  async function handleCreate() {
    setProblem(null);
    const numeric = kind === "percent" ? Number(value.replace(",", ".")) : parseMoney(value);
    if (code.trim().length < 3) return setProblem("Informe o código do cupom (mínimo 3 caracteres).");
    if (!numeric || numeric <= 0) return setProblem("Informe o valor do desconto.");
    if (!validFrom) return setProblem("Informe a partir de quando o cupom vale.");
    if (!allPlans && selected.length === 0) return setProblem("Escolha ao menos um plano.");

    setSaving(true);
    try {
      const created = await createAdminCoupon({
        code: code.trim().toUpperCase(),
        description: description.trim() || null,
        kind,
        value: numeric,
        planCodes: allPlans ? null : selected,
        validFrom,
        validUntil: validUntil || null,
        maxRedemptions: maxUses ? Number(maxUses) : null,
        durationMonths: months ? Number(months) : null,
        reason: reason || undefined,
      });
      setNotice({ ok: true, text: `Cupom ${created.code} criado.` });
      setOpen(false);
      setCode("");
      setValue("");
      setDescription("");
      setReason("");
      reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Falha ao criar o cupom.");
    } finally {
      setSaving(false);
    }
  }

  async function copyLink(coupon: AdminCouponView) {
    const link = `${window.location.origin}/billing?cupom=${encodeURIComponent(coupon.code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setNotice({ ok: true, text: `Link copiado: ${link}` });
    } catch {
      setNotice({ ok: true, text: `Link de divulgação: ${link}` });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center gap-3">
        <p className="text-xs text-slate-500">
          Cupom vale só na primeira assinatura, um uso por empresa. Com campanha em vigor, vale o maior desconto.
        </p>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shrink-0">
          <Plus className="h-4 w-4" />
          Novo cupom
        </button>
      </div>

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && <AlertBanner variant={notice.ok ? "success" : "warning"}>{notice.text}</AlertBanner>}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Código</th>
              <th className="px-3 py-2">Desconto</th>
              <th className="px-3 py-2">Planos</th>
              <th className="px-3 py-2">Validade</th>
              <th className="px-3 py-2 text-right">Usos</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !data && (
              <tr><td colSpan={7} className="px-3 py-6 text-slate-500">Carregando...</td></tr>
            )}
            {data && data.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-slate-500">Nenhum cupom. Crie o primeiro em “Novo cupom”.</td></tr>
            )}
            {(data ?? []).map((coupon) => {
              const situation = couponSituationPresentation(coupon.situation);
              return (
                <tr key={coupon.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <span className="font-mono font-semibold text-slate-900">{coupon.code}</span>
                    {coupon.description && <span className="block text-[11px] text-slate-500">{coupon.description}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-emerald-700 font-medium">{couponOfferLabel(coupon)}</td>
                  <td className="px-3 py-2 text-xs">{coupon.planCodes === null ? "Todos" : coupon.planNames.join(", ")}</td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap">
                    {formatDate(coupon.validFrom)} {coupon.validUntil ? `a ${formatDate(coupon.validUntil)}` : "· sem fim"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {coupon.redemptions}
                    {coupon.maxRedemptions !== null ? ` / ${coupon.maxRedemptions}` : ""}
                  </td>
                  <td className="px-3 py-2"><StatusPill tone={situation.tone} size="sm">{situation.label}</StatusPill></td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end items-center gap-1 whitespace-nowrap">
                      <button type="button" title="Copiar link de divulgação" aria-label="Copiar link" onClick={() => copyLink(coupon)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
                        <Link2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => run(() => setAdminCouponActive(coupon.id, !coupon.isActive), coupon.isActive ? "Cupom pausado." : "Cupom reativado.")}
                        className="rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                      >
                        {coupon.isActive ? "Pausar" : "Reativar"}
                      </button>
                      {coupon.redemptions === 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (await confirm({ title: `Excluir o cupom ${coupon.code}?`, message: "Ele nunca foi usado; a exclusão não pode ser desfeita.", tone: "danger" })) {
                              void run(() => deleteAdminCoupon(coupon.id), "Cupom excluído.");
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

      <SidePanel
        open={open}
        title="Novo cupom"
        description="O cliente digita o código ao assinar pela primeira vez (ou usa o link de divulgação)."
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancelar</button>
            <button type="button" onClick={handleCreate} disabled={saving} className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold">
              {saving ? "Criando..." : "Criar cupom"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {problem && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{problem}</p>}
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Código</span>
              <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))} maxLength={40} className={`${field} font-mono`} placeholder="BEMVINDO20" />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Descrição interna</span>
              <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} className={field} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Tipo</span>
              <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className={field}>
                <option value="percent">Desconto em %</option>
                <option value="fixed">Desconto em R$</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">{kind === "percent" ? "Desconto (%)" : "Desconto (R$)"}</span>
              <input value={value} onChange={(event) => setValue(event.target.value)} inputMode="decimal" className={field} placeholder={kind === "percent" ? "20" : "30,00"} />
            </label>
          </div>
          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={allPlans} onChange={(event) => setAllPlans(event.target.checked)} />
              Todos os planos à venda pelo site
            </label>
            {!allPlans && (
              <div className="grid grid-cols-1 gap-1 rounded-lg border border-slate-200 p-2 max-h-48 overflow-y-auto">
                {salePlans.map((plan) => (
                  <label key={plan.code} className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={selected.includes(plan.code)}
                      onChange={(event) =>
                        setSelected((current) => (event.target.checked ? [...current, plan.code] : current.filter((item) => item !== plan.code)))
                      }
                    />
                    {plan.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Vale a partir de</span>
              <input type="date" value={validFrom} onChange={(event) => setValidFrom(event.target.value)} className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Até (vazio = sem fim)</span>
              <input type="date" value={validUntil} min={validFrom || undefined} onChange={(event) => setValidUntil(event.target.value)} className={field} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Limite de usos (vazio = sem limite)</span>
              <input value={maxUses} onChange={(event) => setMaxUses(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Desconto por (meses; vazio = sem prazo)</span>
              <input value={months} onChange={(event) => setMonths(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600">Motivo (vai para a auditoria)</span>
            <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className={field} />
          </label>
        </div>
      </SidePanel>
    </div>
  );
}
