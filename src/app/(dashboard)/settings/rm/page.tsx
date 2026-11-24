"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/settings/rm/page.tsx
 * CAMADA:  Presentation / UI (Wizard de Configuração TOTVS RM)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Guia o administrador (owner/admin) em 3 passos simples para conectar o TOTVS RM:
 * 1. Servidor & Credenciais (URL/DNS, Usuário e Senha criptografada).
 * 2. Rotas & Consulta SQL (TBCONSULTASQL + DataServers).
 * 3. Eventos Padrão da Folha (Titular e Dependente para Histórico e Envelope).
 * Inclui botão de Teste Real de Conectividade antes da gravação.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do Wizard de configuração RM em 3 etapas.
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  KeyRound,
  PlugZap,
  Save,
  Server,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_RM_SETTINGS,
  fetchRmSettings,
  RmConnectionTestResult,
  RmSettingsDTO,
  saveRmSettings,
  testRmConnection,
} from "@/services/rm-settings.service";
import { hasPermission } from "@/lib/rbac";

export default function RmSettingsWizardPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<RmSettingsDTO>(DEFAULT_RM_SETTINGS);
  const [role, setRole] = useState<string>("viewer");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<RmConnectionTestResult | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    /**
     * Carrega a configuração RM salva da organização ao abrir o Wizard.
     */
    async function load() {
      try {
        const resp = await fetchRmSettings();
        setRole(resp.role);
        if (resp.settings) {
          setForm({ ...DEFAULT_RM_SETTINGS, ...resp.settings, authPass: "" });
        }
      } catch (err) {
        setFeedback({
          type: "err",
          text: err instanceof Error ? err.message : "Erro ao carregar dados.",
        });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const canConfigure = hasPermission(role, "rm:configure");

  /**
   * Dispara o teste real de conectividade contra o servidor TOTVS RM informado.
   */
  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testRmConnection(form);
      setTestResult(result);
    } catch (err) {
      setTestResult({
        status: "ERRO",
        mensagem: err instanceof Error ? err.message : "Falha ao testar conexão.",
      });
    } finally {
      setTesting(false);
    }
  }

  /**
   * Persiste a configuração RM criptografada no Supabase.
   */
  async function handleSave() {
    setSaving(true);
    setFeedback(null);
    try {
      const resp = await saveRmSettings(form);
      setFeedback({ type: "ok", text: resp.mensagem });
      setForm((prev) => ({ ...prev, hasPasswordSaved: true, authPass: "" }));
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao salvar.",
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Carregando configurações do RM...</div>;
  }

  if (!canConfigure) {
    return (
      <div className="max-w-xl rounded-xl bg-amber-50 border border-amber-200 p-6 text-amber-900">
        <h2 className="font-bold text-base mb-1">Acesso Restrito (RBAC)</h2>
        <p className="text-sm">
          Seu perfil atual não possui permissão para alterar credenciais do TOTVS RM.
          Solicite ao Proprietário ou Administrador da organização.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Wizard de Conexão TOTVS RM
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure o endereço do servidor RM e as credenciais de integração. Suas senhas
          são protegidas com criptografia AES-256-GCM.
        </p>
      </div>

      {/* Stepper do Wizard */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { id: 1 as const, label: "1. Servidor e Credenciais", icon: Server },
          { id: 2 as const, label: "2. Rotas e Consulta SQL", icon: Database },
          { id: 3 as const, label: "3. Eventos da Folha", icon: SlidersHorizontal },
        ].map((item) => {
          const Icon = item.icon;
          const active = step === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={`flex items-center gap-2.5 p-3.5 rounded-xl border text-left transition ${
                active
                  ? "bg-blue-50 border-blue-500 text-blue-800 font-semibold"
                  : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="text-sm">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Card do Passo Atual */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                URL / DNS do Servidor TOTVS RM (Host)
              </label>
              <input
                type="url"
                value={form.hostUrl}
                onChange={(e) => setForm({ ...form, hostUrl: e.target.value })}
                placeholder="https://rm.suaempresa.com.br:8051"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Usuário de Integração (RM)
                </label>
                <input
                  type="text"
                  value={form.authUser}
                  onChange={(e) => setForm({ ...form, authUser: e.target.value })}
                  placeholder="Ex: webservice.gentesync"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Senha de Integração (RM)
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="password"
                    value={form.authPass ?? ""}
                    onChange={(e) => setForm({ ...form, authPass: e.target.value })}
                    placeholder={
                      form.hasPasswordSaved
                        ? "•••••••• (deixe vazio para manter a atual)"
                        : "Digite a senha do usuário RM"
                    }
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rota Consulta SQL (TBCONSULTASQL)
              </label>
              <input
                type="text"
                value={form.rotaConsultaSql}
                onChange={(e) => setForm({ ...form, rotaConsultaSql: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código da Sentença SQL
              </label>
              <input
                type="text"
                value={form.codSentencaLookup}
                onChange={(e) =>
                  setForm({ ...form, codSentencaLookup: e.target.value })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Coligada da Consulta
              </label>
              <input
                type="number"
                value={form.codColigadaLookup}
                onChange={(e) =>
                  setForm({ ...form, codColigadaLookup: Number(e.target.value) || 1 })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Sistema da Consulta
              </label>
              <input
                type="text"
                value={form.codSistemaLookup}
                onChange={(e) => setForm({ ...form, codSistemaLookup: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rota DataServer Histórico de Saúde
              </label>
              <input
                type="text"
                value={form.rotaFopAssistencia}
                onChange={(e) =>
                  setForm({ ...form, rotaFopAssistencia: e.target.value })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rota DataServer Envelope de Pagamento
              </label>
              <input
                type="text"
                value={form.rotaFopEnvelope}
                onChange={(e) => setForm({ ...form, rotaFopEnvelope: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Evento Padrão — Histórico Saúde (Titular)
              </label>
              <input
                type="text"
                value={form.evtSaudeTitular}
                onChange={(e) => setForm({ ...form, evtSaudeTitular: e.target.value })}
                placeholder="Ex: 7000"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Evento Padrão — Histórico Saúde (Dependente)
              </label>
              <input
                type="text"
                value={form.evtSaudeDependente}
                onChange={(e) =>
                  setForm({ ...form, evtSaudeDependente: e.target.value })
                }
                placeholder="Ex: 9099"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Evento Padrão — Envelope Folha (Titular)
              </label>
              <input
                type="text"
                value={form.evtEnvelopeTitular}
                onChange={(e) =>
                  setForm({ ...form, evtEnvelopeTitular: e.target.value })
                }
                placeholder="Ex: 7000"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Evento Padrão — Envelope Folha (Dependente)
              </label>
              <input
                type="text"
                value={form.evtEnvelopeDependente}
                onChange={(e) =>
                  setForm({ ...form, evtEnvelopeDependente: e.target.value })
                }
                placeholder="Ex: 9099"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        )}

        {/* Resultado do Teste de Conexão */}
        {testResult && (
          <div
            className={`flex items-center gap-2.5 p-3.5 rounded-xl border text-sm ${
              testResult.status === "SUCESSO"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {testResult.status === "SUCESSO" ? (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            ) : (
              <XCircle className="h-5 w-5 shrink-0" />
            )}
            <span>{testResult.mensagem}</span>
          </div>
        )}

        {/* Feedback de Salvamento */}
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-sm ${
              feedback.type === "ok"
                ? "bg-blue-50 border-blue-200 text-blue-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Rodapé de Ações do Wizard */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing || !form.hostUrl || !form.authUser}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-sm font-medium text-slate-700 transition"
          >
            <PlugZap className="h-4 w-4 text-amber-500" />
            {testing ? "Testando conexão..." : "Testar Conexão RM"}
          </button>

          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Voltar
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}
                className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                Próximo Passo
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                <Save className="h-4 w-4" />
                {saving ? "Salvando..." : "Salvar Configuração RM"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}