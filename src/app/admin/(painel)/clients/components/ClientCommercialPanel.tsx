"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/clients/components/ClientCommercialPanel.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Ações comerciais na ficha do cliente (o administrador decide tudo):
 * - Desconto: % ou R$, por N meses ou sem prazo, a partir do próximo ciclo (padrão) ou já na
 *   fatura em aberto; lista com situação e "Encerrar".
 * - Cortesia: até uma data (renovável), com o plano que define o limite de vidas; "Encerrar".
 * - Planos privados: liberar ou retirar para a empresa.
 * - Carga grátis extra: limite de vidas escolhido (padrão = parâmetro geral).
 * As regras e validações ficam no servidor (`lib/admin/commercial.ts`); este componente só coleta
 * os dados, chama o serviço e avisa o resultado por `onChanged`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `modules/admin/admin-labels.ts`, `modules/billing/pricing.ts`
 * - Consumido por: `admin/(painel)/clients/[id]/page.tsx`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * - [01/12/2026] v1.1.0: Liberação de planos privados; origem do desconto.
 * =========================================================================================
 */

import { useConfirm } from "@/components/confirm-dialog";
import { useState } from "react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import {
  DISCOUNT_SOURCE_LABEL,
  discountSituationPresentation,
  discountValueLabel,
  formatDate,
  lastCoveredDay,
} from "@/modules/admin/admin-labels";
import { discountSituation } from "@/modules/billing/pricing";
import {
  createClientDiscount,
  endClientCourtesy,
  endClientDiscount,
  grantClientCourtesy,
  grantClientFreeLoad,
  setClientPlanAssignment,
  type AdminClientDetail,
} from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface ClientCommercialPanelProps {
  clientId: string;
  commercial: AdminClientDetail["commercial"];
  onChanged: (message: { ok: boolean; text: string }) => void;
}

const field = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm";
const primary = "px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold";
const secondary = "px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-sm font-semibold";

function parseMoneyToCents(text: string): number | null {
  const normalized = text.replace(/\./g, "").replace(",", ".").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export function ClientCommercialPanel({ clientId, commercial, onChanged }: ClientCommercialPanelProps) {
  const today = commercial.today;
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);

  // Desconto
  const [kind, setKind] = useState<"percent" | "fixed">("percent");
  const [amount, setAmount] = useState("");
  const [months, setMonths] = useState("");
  const [applyNow, setApplyNow] = useState(false);
  const [discountReason, setDiscountReason] = useState("");

  // Cortesia
  const courtesyActive = commercial.courtesyActive;
  const defaultPlan = commercial.plans.find((plan) => plan.isActive)?.code ?? "";
  const [untilDate, setUntilDate] = useState("");
  const [planCode, setPlanCode] = useState(defaultPlan);
  const [courtesyReason, setCourtesyReason] = useState("");

  // Planos privados
  const assignedCodes = new Set(commercial.assignedPlans.map((plan) => plan.code));
  const assignable = commercial.plans.filter((plan) => !plan.isPublic && !plan.archived && !assignedCodes.has(plan.code));
  const [privateCode, setPrivateCode] = useState(assignable[0]?.code ?? "");

  // Carga grátis extra
  const [freeLives, setFreeLives] = useState(String(commercial.defaultFreeLives));
  const [freeReason, setFreeReason] = useState("");

  async function run(key: string, action: () => Promise<string>) {
    setBusy(key);
    try {
      onChanged({ ok: true, text: await action() });
    } catch (err) {
      onChanged({ ok: false, text: err instanceof Error ? err.message : "Falha na operação." });
    } finally {
      setBusy(null);
    }
  }

  function handleCreateDiscount() {
    const value = kind === "percent" ? Number(amount.replace(",", ".")) : parseMoneyToCents(amount);
    if (!value || value <= 0) return onChanged({ ok: false, text: "Informe o valor do desconto." });
    const duration = months.trim() === "" ? null : Number(months);
    if (duration !== null && (!Number.isInteger(duration) || duration < 1)) {
      return onChanged({ ok: false, text: "Duração em meses deve ser um número inteiro (ou vazio para sem prazo)." });
    }
    void run("discount", async () => {
      const result = await createClientDiscount(clientId, {
        kind,
        value,
        months: duration,
        applyToOpenInvoice: applyNow,
        reason: discountReason || undefined,
      });
      setAmount("");
      setMonths("");
      setDiscountReason("");
      return `Desconto criado: vale para vencimentos a partir de ${formatDate(result.startsOn)}${
        result.endsOn ? ` até ${formatDate(lastCoveredDay(result.endsOn))}` : " (sem prazo)"
      }.`;
    });
  }

  async function handleEndDiscount(discountId: string) {
    if (!(await confirm({ title: "Encerrar este desconto hoje?", message: "As próximas cobranças voltam ao preço de tabela.", tone: "warning" }))) return;
    void run(`end-${discountId}`, async () => {
      await endClientDiscount(clientId, discountId);
      return "Desconto encerrado.";
    });
  }

  function handleCourtesy() {
    if (!untilDate) return onChanged({ ok: false, text: "Informe até quando vale a cortesia." });
    void run("courtesy", async () => {
      await grantClientCourtesy(clientId, { untilDate, planCode, reason: courtesyReason || undefined });
      setCourtesyReason("");
      return `Cortesia ${courtesyActive ? "renovada" : "concedida"} até ${formatDate(untilDate)}.`;
    });
  }

  async function handleEndCourtesy() {
    if (!(await confirm({ title: "Encerrar a cortesia agora?", message: "A cobrança volta a ser gerada.", tone: "warning" }))) return;
    void run("end-courtesy", async () => {
      const result = await endClientCourtesy(clientId);
      return result.nextDueDate
        ? `Cortesia encerrada. Próxima cobrança vence em ${formatDate(result.nextDueDate)}.`
        : "Cortesia encerrada.";
    });
  }

  function handleAssign(code: string, assigned: boolean) {
    if (!code) return;
    void run(`plan-${code}`, async () => {
      await setClientPlanAssignment(clientId, code, assigned);
      return assigned ? "Plano privado liberado para a empresa." : "Plano privado retirado da empresa.";
    });
  }

  function handleFreeLoad() {
    const lives = Number(freeLives);
    if (!Number.isInteger(lives) || lives < 1) return onChanged({ ok: false, text: "Informe o limite de vidas." });
    void run("free", async () => {
      const result = await grantClientFreeLoad(clientId, { maxLives: lives, reason: freeReason || undefined });
      setFreeReason("");
      return `Carga grátis extra liberada (rodada ${result.round}, até ${result.maxLives} vidas).`;
    });
  }

  return (
    <div className="space-y-6">
      <ViewCard
        title="Desconto"
        description="Em % acompanha o preço do plano; em R$ é fixo. Vale para as cobranças pela data de vencimento."
      >
        <div className="space-y-5">
          <DataTable
            columns={[
              { header: "Desconto", render: (row) => discountValueLabel(row) },
              { header: "Origem", render: (row) => DISCOUNT_SOURCE_LABEL[row.source] ?? row.source },
              { header: "Vencimentos a partir de", render: (row) => formatDate(row.startsOn) },
              { header: "Até", render: (row) => (row.endsOn ? formatDate(lastCoveredDay(row.endsOn)) : "Sem prazo") },
              {
                header: "Situação",
                render: (row) => {
                  const presentation = discountSituationPresentation(discountSituation(row, today));
                  return <StatusPill tone={presentation.tone} size="sm">{presentation.label}</StatusPill>;
                },
              },
              { header: "Motivo", className: "text-xs", render: (row) => row.reason ?? "" },
              {
                header: "",
                align: "right",
                render: (row) =>
                  discountSituation(row, today) !== "ended" ? (
                    <button
                      type="button"
                      onClick={() => handleEndDiscount(row.id)}
                      disabled={busy !== null}
                      className="text-xs text-red-700 hover:underline disabled:opacity-60"
                    >
                      Encerrar
                    </button>
                  ) : null,
              },
            ]}
            rows={commercial.discounts}
            rowKey={(row) => row.id}
            emptyText="Nenhum desconto."
          />

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-xs text-slate-600">Tipo</span>
              <select value={kind} onChange={(event) => setKind(event.target.value as "percent" | "fixed")} className={field}>
                <option value="percent">Percentual (%)</option>
                <option value="fixed">Valor fixo (R$)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-slate-600">{kind === "percent" ? "Desconto (%)" : "Desconto (R$)"}</span>
              <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder={kind === "percent" ? "20" : "30,00"} className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-slate-600">Duração em meses (vazio = sem prazo)</span>
              <input value={months} onChange={(event) => setMonths(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-slate-600">Motivo</span>
              <input value={discountReason} onChange={(event) => setDiscountReason(event.target.value)} maxLength={500} className={field} />
            </label>
          </div>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-4 text-sm text-slate-700">
              <label className="inline-flex items-center gap-2">
                <input type="radio" checked={!applyNow} onChange={() => setApplyNow(false)} />
                A partir do próximo ciclo
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="radio" checked={applyNow} onChange={() => setApplyNow(true)} />
                Já na fatura em aberto
              </label>
            </div>
            <button type="button" onClick={handleCreateDiscount} disabled={busy !== null} className={primary}>
              {busy === "discount" ? "Aplicando..." : "Aplicar desconto"}
            </button>
          </div>
        </div>
      </ViewCard>

      <ViewCard
        title="Cortesia"
        description="Acesso sem cobrança até uma data. Com assinatura no Asaas, a cobrança fica suspensa enquanto durar."
        headerRight={
          courtesyActive ? (
            <StatusPill tone="success">
              Em cortesia até {formatDate(lastCoveredDay(commercial.courtesyUntil!.slice(0, 10)))}
            </StatusPill>
          ) : (
            <StatusPill tone="neutral">Sem cortesia</StatusPill>
          )
        }
      >
        <div className="space-y-4">
          {courtesyActive && commercial.courtesyPlanName && (
            <p className="text-sm text-slate-600">Limite de vidas do plano: {commercial.courtesyPlanName}.</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-xs text-slate-600">Até (último dia da cortesia)</span>
              <input type="date" value={untilDate} min={today} onChange={(event) => setUntilDate(event.target.value)} className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-slate-600">Plano (limite de vidas)</span>
              <select value={planCode} onChange={(event) => setPlanCode(event.target.value)} className={field}>
                {commercial.plans.map((plan) => (
                  <option key={plan.code} value={plan.code}>
                    {plan.name}
                    {plan.isActive ? "" : " (inativo)"} · {formatCurrencyFromCents(plan.priceCents)}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-slate-600">Motivo</span>
              <input value={courtesyReason} onChange={(event) => setCourtesyReason(event.target.value)} maxLength={500} className={field} />
            </label>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {courtesyActive && (
              <button type="button" onClick={handleEndCourtesy} disabled={busy !== null} className={secondary}>
                {busy === "end-courtesy" ? "Encerrando..." : "Encerrar cortesia"}
              </button>
            )}
            <button type="button" onClick={handleCourtesy} disabled={busy !== null} className={primary}>
              {busy === "courtesy" ? "Salvando..." : courtesyActive ? "Renovar cortesia" : "Conceder cortesia"}
            </button>
          </div>
        </div>
      </ViewCard>

      <ViewCard
        title="Planos privados"
        description="Planos privados não aparecem na vitrine; só para as empresas liberadas aqui."
      >
        <div className="space-y-3">
          {commercial.assignedPlans.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum plano privado liberado.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {commercial.assignedPlans.map((plan) => (
                <li key={plan.code} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>{plan.name}</span>
                  <button type="button" onClick={() => handleAssign(plan.code, false)} disabled={busy !== null} className="text-xs text-red-700 hover:underline disabled:opacity-60">
                    Retirar
                  </button>
                </li>
              ))}
            </ul>
          )}
          {assignable.length > 0 && (
            <div className="flex gap-2">
              <select value={privateCode} onChange={(event) => setPrivateCode(event.target.value)} className={field}>
                {assignable.map((plan) => (
                  <option key={plan.code} value={plan.code}>
                    {plan.name} · {formatCurrencyFromCents(plan.priceCents)}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => handleAssign(privateCode, true)} disabled={busy !== null} className={secondary}>
                Liberar
              </button>
            </div>
          )}
        </div>
      </ViewCard>

      <ViewCard
        title="Carga grátis extra"
        description="Libera mais uma carga gratuita. Só tem efeito enquanto a empresa não tem assinatura em vigor nem cortesia."
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Cargas extras já concedidas: {commercial.freeLoadRound}
            {commercial.freeLoadMaxLives ? ` · limite atual ${commercial.freeLoadMaxLives} vidas` : ""} · padrão{" "}
            {commercial.defaultFreeLives} vidas.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:items-end">
            <label className="space-y-1">
              <span className="text-xs text-slate-600">Limite de vidas</span>
              <input value={freeLives} onChange={(event) => setFreeLives(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} />
            </label>
            <label className="space-y-1 md:col-span-1">
              <span className="text-xs text-slate-600">Motivo</span>
              <input value={freeReason} onChange={(event) => setFreeReason(event.target.value)} maxLength={500} className={field} />
            </label>
            <div className="flex justify-end">
              <button type="button" onClick={handleFreeLoad} disabled={busy !== null} className={primary}>
                {busy === "free" ? "Liberando..." : "Liberar carga grátis"}
              </button>
            </div>
          </div>
        </div>
      </ViewCard>
    </div>
  );
}
