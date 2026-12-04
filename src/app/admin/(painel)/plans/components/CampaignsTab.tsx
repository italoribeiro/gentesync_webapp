"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/plans/components/CampaignsTab.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aba "Campanhas": tabela (nome, oferta, planos, período, público, duração, situação, empresas
 * que entraram) com "Encerrar", e o formulário de nova campanha no painel lateral: nome,
 * descrição, tipo de oferta (preço promocional, % ou R$), valor, planos (ou todos), período,
 * público (só novas assinaturas ou novas e atuais) e por quantos meses o cliente mantém a oferta.
 * As regras e validações ficam no servidor (`lib/admin/campaigns.ts`).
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
import { Plus } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { SidePanel } from "@/components/side-panel";
import { StatusPill } from "@/components/status-pill";
import { discountSituationPresentation, discountValueLabel, formatDate } from "@/modules/admin/admin-labels";
import {
  createAdminCampaign,
  endAdminCampaign,
  fetchAdminCampaigns,
  fetchAdminPlans,
  type AdminCampaignView,
} from "@/services/admin.service";
import { useAdminData } from "../../use-admin-data";

const field = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200";

function parseMoney(text: string): number | null {
  const normalized = text.replace(/\./g, "").replace(",", ".").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

function offerLabel(campaign: AdminCampaignView): string {
  const value = discountValueLabel(campaign);
  return campaign.kind === "fixed" ? `- ${value}` : campaign.kind === "percent" ? `- ${value}` : value;
}

export function CampaignsTab() {
  const { data, error, loading, reload } = useAdminData(fetchAdminCampaigns);
  const plans = useAdminData(() => fetchAdminPlans(false));
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"price" | "percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [allPlans, setAllPlans] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [audience, setAudience] = useState<"new" | "new_and_existing">("new");
  const [months, setMonths] = useState("3");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const salePlans = (plans.data?.plans ?? []).filter((plan) => plan.checkoutEnabled);

  async function handleCreate() {
    setProblem(null);
    const numeric = kind === "percent" ? Number(value.replace(",", ".")) : parseMoney(value);
    if (name.trim().length < 3) return setProblem("Dê um nome à campanha.");
    if (!numeric || numeric <= 0) return setProblem("Informe o valor da oferta.");
    if (!startsOn || !endsOn) return setProblem("Informe o período da campanha.");
    if (!allPlans && selected.length === 0) return setProblem("Escolha ao menos um plano.");
    if (kind === "price" && allPlans) return setProblem("Preço promocional vale para planos específicos: escolha os planos.");
    const duration = Number(months);
    if (!Number.isInteger(duration) || duration < 1) return setProblem("Informe por quantos meses o cliente mantém a oferta.");

    setSaving(true);
    try {
      const result = await createAdminCampaign({
        name: name.trim(),
        description: description.trim() || null,
        kind,
        value: numeric,
        planCodes: allPlans ? null : selected,
        startsOn,
        endsOn,
        audience,
        durationMonths: duration,
        reason: reason || undefined,
      });
      setNotice({
        ok: true,
        text: `Campanha "${result.campaign.name}" criada${
          audience === "new_and_existing" ? `; aplicada a ${result.appliedToExisting} cliente(s) atual(is)` : ""
        }.`,
      });
      setOpen(false);
      setName("");
      setDescription("");
      setValue("");
      setReason("");
      reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Falha ao criar a campanha.");
    } finally {
      setSaving(false);
    }
  }

  async function handleEnd(campaign: AdminCampaignView) {
    if (!(await confirm({ title: `Encerrar "${campaign.name}" agora?`, message: "Novos clientes deixam de receber; quem já entrou mantém a oferta.", tone: "warning" }))) return;
    try {
      const result = await endAdminCampaign(campaign.id);
      setNotice({ ok: true, text: `Campanha encerrada (${result.canceledScheduled} oferta(s) ainda não iniciada(s) cancelada(s)).` });
      reload();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha ao encerrar." });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center gap-3">
        <p className="text-xs text-slate-500">
          Campanha aparece na vitrine (“de R$ 199 por R$ 149 até 31/12”). Cupom e campanha não se somam: vale o maior desconto.
        </p>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shrink-0">
          <Plus className="h-4 w-4" />
          Nova campanha
        </button>
      </div>

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && <AlertBanner variant={notice.ok ? "success" : "warning"}>{notice.text}</AlertBanner>}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Campanha</th>
              <th className="px-3 py-2">Oferta</th>
              <th className="px-3 py-2">Planos</th>
              <th className="px-3 py-2">Período</th>
              <th className="px-3 py-2">Público</th>
              <th className="px-3 py-2 text-right">Duração</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2 text-right">Empresas</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !data && (
              <tr><td colSpan={9} className="px-3 py-6 text-slate-500">Carregando...</td></tr>
            )}
            {data && data.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-6 text-slate-500">Nenhuma campanha. Crie a primeira em “Nova campanha”.</td></tr>
            )}
            {(data ?? []).map((campaign) => {
              const situation = discountSituationPresentation(campaign.situation);
              return (
                <tr key={campaign.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <span className="font-medium text-slate-900">{campaign.name}</span>
                    {campaign.description && <span className="block text-[11px] text-slate-500">{campaign.description}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap font-medium text-emerald-700">{offerLabel(campaign)}</td>
                  <td className="px-3 py-2 text-xs">{campaign.planCodes === null ? "Todos" : campaign.planNames.join(", ")}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-xs">{formatDate(campaign.startsOn)} a {formatDate(campaign.endsOn)}</td>
                  <td className="px-3 py-2 text-xs">{campaign.audience === "new" ? "Novas assinaturas" : "Novas e atuais"}</td>
                  <td className="px-3 py-2 text-right text-xs whitespace-nowrap">{campaign.durationMonths} {campaign.durationMonths === 1 ? "mês" : "meses"}</td>
                  <td className="px-3 py-2"><StatusPill tone={situation.tone} size="sm">{situation.label}</StatusPill></td>
                  <td className="px-3 py-2 text-right tabular-nums">{campaign.adoptions}</td>
                  <td className="px-3 py-2 text-right">
                    {campaign.situation !== "ended" && (
                      <button type="button" onClick={() => handleEnd(campaign)} className="rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50">
                        Encerrar
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <SidePanel
        open={open}
        title="Nova campanha"
        description="Quem entra mantém a oferta pelos meses escolhidos, mesmo depois do fim da campanha."
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancelar</button>
            <button type="button" onClick={handleCreate} disabled={saving} className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold">
              {saving ? "Criando..." : "Criar campanha"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {problem && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{problem}</p>}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600">Nome (aparece na vitrine)</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} className={field} placeholder="Ex.: Black Friday" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600">Descrição interna</span>
            <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Tipo de oferta</span>
              <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className={field}>
                <option value="percent">Desconto em %</option>
                <option value="fixed">Desconto em R$</option>
                <option value="price">Preço promocional (R$)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">{kind === "percent" ? "Desconto (%)" : kind === "fixed" ? "Desconto (R$)" : "Preço promocional (R$)"}</span>
              <input value={value} onChange={(event) => setValue(event.target.value)} inputMode="decimal" className={field} placeholder={kind === "percent" ? "20" : "149,00"} />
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
                        setSelected((current) => (event.target.checked ? [...current, plan.code] : current.filter((code) => code !== plan.code)))
                      }
                    />
                    {plan.name} · {(plan.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">De</span>
              <input type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Até (último dia)</span>
              <input type="date" value={endsOn} min={startsOn || undefined} onChange={(event) => setEndsOn(event.target.value)} className={field} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Público</span>
              <select value={audience} onChange={(event) => setAudience(event.target.value as typeof audience)} className={field}>
                <option value="new">Só novas assinaturas</option>
                <option value="new_and_existing">Novas e clientes atuais</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Cliente mantém por (meses)</span>
              <input value={months} onChange={(event) => setMonths(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} />
            </label>
          </div>
          {audience === "new_and_existing" && (
            <p className="text-xs text-amber-700">Clientes atuais dos planos recebem a oferta a partir do próximo ciclo (não antes do início da campanha).</p>
          )}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600">Motivo (vai para a auditoria)</span>
            <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className={field} />
          </label>
        </div>
      </SidePanel>
    </div>
  );
}
