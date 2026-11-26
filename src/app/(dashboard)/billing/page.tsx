"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/page.tsx
 * CAMADA:  Presentation / Assinatura & Ativação (Visual Placeholder)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exibe a tela visual de ativação de assinatura para empresas com status `inactive`.
 * As integrações de checkout/pagamento serão conectadas na próxima fase do roadmap.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação da tela visual de assinatura e desbloqueio de módulos.
 * =========================================================================================
 */

import { CheckCircle2, CreditCard, Lock, ShieldCheck, Sparkles } from "lucide-react";

export default function BillingPage() {
  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold mb-3">
          <Lock className="h-3.5 w-3.5" />
          Conta aguardando ativação de assinatura
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          Ative sua Assinatura GenteSync
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Assim que o plano for ativado, todos os módulos de automação para TOTVS RM e a gestão de equipe serão desbloqueados automaticamente.
        </p>
      </div>

      {/* Card Visual de Pagamento */}
      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-6">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-blue-600 text-white flex items-center justify-center">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                GenteSync Enterprise — Módulo Coparticipação
              </h2>
              <p className="text-xs text-slate-500">
                Integração nativa TOTVS RM, auditoria automática e gestão de usuários RBAC.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4 text-blue-600" />
            Ambiente Seguro
          </span>
        </div>

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
          {[
            "Saneamento e Data Quality de faturas",
            "Raio-X automático no TOTVS RM",
            "Gravação no Histórico de Saúde e Folha",
            "Cadastro de Operadores DP e Visualizadores",
          ].map((item) => (
            <li key={item} className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="text-xs text-slate-500">
            Checkout automatizado em breve. Para ativação imediata em testes, altere{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded">subscription_status</code>{" "}
            para <code className="bg-slate-100 px-1.5 py-0.5 rounded">active</code> no banco.
          </p>

          <button
            type="button"
            disabled
            className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600/80 text-white text-sm font-semibold cursor-not-allowed"
          >
            <CreditCard className="h-4 w-4" />
            Ir para Pagamento (Em breve)
          </button>
        </div>
      </div>
    </div>
  );
}