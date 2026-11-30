"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/plans/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Planos e Preços)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Edição dos planos do módulo Coparticipação. O novo preço vale para as assinaturas novas e para
 * as atuais a partir do próximo ciclo; a tela mostra o relatório da propagação (assinaturas e
 * cobranças alteradas, negociadas mantidas, falhas). Limite de vidas maior readmite linhas
 * "Fora do plano". Tudo auditado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `components/PlanEditor.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { AlertBanner } from "@/components/alert-banner";
import { PageHeader } from "@/components/page-header";
import { fetchAdminPlans, saveAdminPlan } from "@/services/admin.service";
import { useAdminData } from "../use-admin-data";
import { PlanEditor, type PlanChanges } from "./components/PlanEditor";

export default function AdminPlansPage() {
  const { data, error, loading, reload } = useAdminData(fetchAdminPlans);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleSave(code: string, changes: PlanChanges, reason: string) {
    setSavingCode(code);
    setNotice(null);
    try {
      const { priceReport } = await saveAdminPlan(code, changes, reason);
      const parts = ["Plano salvo."];
      if (priceReport) {
        parts.push(
          `${priceReport.updatedSubscriptions} assinatura(s) com o novo preço a partir do próximo ciclo`,
          `${priceReport.updatedCharges} cobrança(s) já gerada(s) do próximo ciclo ajustada(s)`,
          `${priceReport.keptNegotiated} com valor negociado mantida(s)`
        );
        if (priceReport.failures.length > 0) {
          parts.push(`${priceReport.failures.length} falha(s): ${priceReport.failures.map((f) => f.message).join("; ")}`);
        }
      }
      setNotice({ ok: !priceReport || priceReport.failures.length === 0, text: parts.join(" · ") });
      reload();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha ao salvar o plano." });
    } finally {
      setSavingCode(null);
    }
  }

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Planos e preços"
        description="Módulo Coparticipação. Preço novo vale para as assinaturas atuais a partir do próximo ciclo."
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && <AlertBanner variant={notice.ok ? "success" : "warning"}>{notice.text}</AlertBanner>}
      {loading && !data && <p className="text-sm text-slate-500">Carregando...</p>}

      <div className="space-y-4">
        {(data ?? []).map((plan) => (
          <PlanEditor
            key={`${plan.code}-${plan.priceCents}-${plan.maxLives}-${plan.name}-${plan.isActive}-${plan.checkoutEnabled}`}
            plan={plan}
            saving={savingCode === plan.code}
            onSave={(changes, reason) => handleSave(plan.code, changes, reason)}
          />
        ))}
      </div>
    </div>
  );
}
