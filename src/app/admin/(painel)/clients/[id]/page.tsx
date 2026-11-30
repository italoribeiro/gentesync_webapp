"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/clients/[id]/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Ficha do Cliente)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Ficha da empresa: assinatura, plano e valor contratado, vidas usadas no ciclo, carga grátis,
 * cadastro, usuários, cobranças, cargas, webhooks, chamadas ao Asaas e ações do painel.
 * Ação disponível: "Conferir com o Asaas" (sincronização forçada, auditada). As ações de troca de
 * plano, desconto, cortesia e acesso de suporte entram nas próximas subfases.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `components/ClientSections.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { formatCnpj, formatDate, freeLoadPresentation, subscriptionPresentation } from "@/modules/admin/admin-labels";
import { fetchAdminClient, syncAdminClient } from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";
import { useAdminData } from "../../use-admin-data";
import { ClientSections } from "../components/ClientSections";

export default function AdminClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, loading, reload } = useAdminData(() => fetchAdminClient(id), id);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleSync() {
    setSyncing(true);
    setNotice(null);
    try {
      const result = await syncAdminClient(id);
      setNotice({
        ok: true,
        text: `Conferido com o Asaas: ${result.chargesSynced} cobrança(s); assinatura ${result.statusBefore} → ${result.statusAfter}.`,
      });
      reload();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha ao conferir." });
    } finally {
      setSyncing(false);
    }
  }

  const subscription = data?.subscription ?? null;
  const subPresentation = subscriptionPresentation(subscription?.status ?? null, subscription?.provider);
  const freeLoad = freeLoadPresentation(subscription?.freeLoad ?? "available");

  return (
    <div className="max-w-7xl space-y-6">
      <Link href="/admin/clients" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" />
        Clientes
      </Link>

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {loading && !data && <p className="text-sm text-slate-500">Carregando...</p>}

      {data && (
        <>
          <PageHeader
            title={data.organization.name as string}
            description={`CNPJ ${formatCnpj(data.organization.cnpj as string | null)} · cliente desde ${formatDate(data.organization.created_at as string)}`}
            actions={
              subscription?.external_subscription_id ? (
                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                  Conferir com o Asaas
                </button>
              ) : undefined
            }
          />

          {notice && <AlertBanner variant={notice.ok ? "success" : "error"}>{notice.text}</AlertBanner>}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Assinatura" value={subPresentation.label} detail={subscription?.planName ?? "Sem plano"} />
            <KpiCard
              label="Valor contratado"
              value={
                subscription?.contracted_price_cents !== null && subscription?.contracted_price_cents !== undefined
                  ? formatCurrencyFromCents(subscription.contracted_price_cents)
                  : "—"
              }
              detail={subscription?.current_period_end ? `Período até ${formatDate(subscription.current_period_end)}` : undefined}
            />
            <KpiCard
              label="Vidas no ciclo"
              value={`${data.lives.used}${data.lives.limit !== null ? ` / ${data.lives.limit}` : ""}`}
              detail={
                data.lives.source === "free"
                  ? "Limite da carga grátis"
                  : data.lives.source === "unlimited"
                    ? "Sem limite"
                    : data.lives.cycleKey
                      ? `Ciclo ${data.lives.cycleKey}`
                      : "Módulo bloqueado"
              }
              tone={data.lives.limit !== null && data.lives.used >= data.lives.limit ? "warning" : "default"}
            />
            <KpiCard label="Carga grátis" value={freeLoad.label} detail={data.rmConfigured ? "RM configurado" : "RM não configurado"} />
          </div>

          <ClientSections detail={data} />
        </>
      )}
    </div>
  );
}
