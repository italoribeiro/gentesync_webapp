"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/page.tsx
 * CAMADA:  Presentation / UI (Workspace do Agente Coparticipação Unimed)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.1.1
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Orquestra visualmente o fluxo completo da Coparticipação Unimed (Upload → Auditoria RM →
 * Preview/Envio Histórico → Preview/Envio Envelope) com KPIs financeiros, Raio-X RM,
 * Tabela Analítica, Visão Kanban e controle RBAC.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do Dashboard completo do Agente Unimed (MVP Final).
 * - [29/11/2026] v1.1.0: Aviso de vidas "Fora do plano" (`PlanLimitNotice`) e status 9.
 * - [02/12/2026] v1.1.1: Carga inicial sem setState síncrono no efeito (regra `react-hooks/set-state-in-effect`).
 * =========================================================================================
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  HeartPulse,
  Kanban,
  Play,
  Send,
  Table2,
  Wallet,
} from "lucide-react";
import { hasPermission } from "@/lib/rbac";
import {
  buildSyntheticPreview,
  calculateUnimedKpis,
  ChunkProgressState,
  deleteUnimedContract,
  fetchUnimedStaging,
  FolhaContextParams,
  formatBrl,
  getSituacaoRmLabel,
  getStatusIntegracaoLabel,
  runChunkedAudit,
  runChunkedEnvelopeSync,
  runChunkedHistorySync,
  runChunkedPanicRevert,
  UnimedStagingRow,
  uploadUnimedSpreadsheet,
} from "@/services/unimed-agent.service";
import { UploadDropzone } from "./components/UploadDropzone";
import { AuditProgress } from "./components/AuditProgress";
import { PanicButton } from "./components/PanicButton";
import { PlanLimitNotice } from "./components/PlanLimitNotice";
import {
  outOfPlanMessage,
  summarizeOutOfPlan,
  type UploadPlanSummary,
} from "@/modules/unimed/plan-limit";

type ActiveTab = "analitica" | "kanban" | "preview-historico" | "preview-envelope";

export default function UnimedCopartAgentPage() {
  const [role, setRole] = useState("viewer");
  const [contratos, setContratos] = useState<string[]>([]);
  const [contratoAtivo, setContratoAtivo] = useState<string | null>(null);
  const [registros, setRegistros] = useState<UnimedStagingRow[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("analitica");
  const [showUpload, setShowUpload] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ChunkProgressState | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  /** Resumo do limite de vidas da última importação (aviso de "Fora do plano"). */
  const [uploadPlan, setUploadPlan] = useState<{
    numContrato: string;
    plano: UploadPlanSummary | null;
  } | null>(null);

  const [folha, setFolha] = useState<FolhaContextParams>({
    anoComp: new Date().getFullYear(),
    mesComp: new Date().getMonth() + 1,
    nroPeriodo: 702,
    dtPagto: new Date().toISOString().slice(0, 10),
    eventoTitular: "7000",
    eventoDependente: "9099",
    reprocessarErros: false,
  });

  const canExecute = hasPermission(role, "agent:execute");
  const canPanic = hasPermission(role, "agent:panic");
  const canManageBilling = hasPermission(role, "billing:manage");

  /**
   * Recarrega a lista de contratos e os registros analíticos da fatura selecionada.
   */
  const applyStaging = useCallback((resp: Awaited<ReturnType<typeof fetchUnimedStaging>>) => {
    setRole(resp.role);
    setContratos(resp.contratos);
    setContratoAtivo(resp.contratoAtivo);
    setRegistros(resp.registros);
    if (!resp.contratoAtivo) setShowUpload(true);
  }, []);

  const showLoadError = useCallback((err: unknown) => {
    setBanner({
      type: "err",
      text: err instanceof Error ? err.message : "Erro ao carregar dados.",
    });
  }, []);

  const loadData = useCallback(async (targetContrato?: string) => {
    setLoading(true);
    try {
      applyStaging(await fetchUnimedStaging(targetContrato));
    } catch (err) {
      showLoadError(err);
    } finally {
      setLoading(false);
    }
  }, [applyStaging, showLoadError]);

  // Carga inicial: o estado só muda quando a resposta chega (`loading` já começa `true`).
  useEffect(() => {
    let active = true;
    fetchUnimedStaging()
      .then((resp) => {
        if (active) applyStaging(resp);
      })
      .catch((err) => {
        if (active) showLoadError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyStaging, showLoadError]);

  const kpis = useMemo(() => calculateUnimedKpis(registros), [registros]);
  const previewHistorico = useMemo(
    () => buildSyntheticPreview(registros, "history", folha),
    [registros, folha]
  );
  const previewEnvelope = useMemo(
    () => buildSyntheticPreview(registros, "envelope", folha),
    [registros, folha]
  );

  const outOfPlanNotice = useMemo(
    () =>
      outOfPlanMessage(
        summarizeOutOfPlan(registros),
        uploadPlan && uploadPlan.numContrato === contratoAtivo ? uploadPlan.plano : null
      ),
    [registros, uploadPlan, contratoAtivo]
  );

  const hasEnvelopeRecords = useMemo(
    () => registros.some((r) => r.status_integracao === 7),
    [registros]
  );

  /**
   * Processa o upload da planilha Excel e abre automaticamente o contrato importado.
   */
  async function handleUpload(file: File) {
    setBusy(true);
    setBanner(null);
    try {
      const resp = await uploadUnimedSpreadsheet(file);
      setUploadPlan({ numContrato: resp.numContrato, plano: resp.plano ?? null });
      setBanner({
        type: "ok",
        text: `Fatura ${resp.numContrato} importada: ${resp.linhasInseridas} válidas e ${resp.linhasRejeitadas} rejeitadas no Data Quality.`,
      });
      setShowUpload(false);
      await loadData(resp.numContrato);
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Erro no upload.",
      });
    } finally {
      setBusy(false);
    }
  }

  /**
   * Dispara a auditoria em lotes (chunks) contra a Consulta SQL do TOTVS RM.
   */
  async function handleAudit() {
    if (!contratoAtivo) return;
    setBusy(true);
    setBanner(null);
    try {
      await runChunkedAudit(contratoAtivo, folha, setProgress);
      setBanner({ type: "ok", text: "Auditoria RM concluída com sucesso." });
      await loadData(contratoAtivo);
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Erro na auditoria.",
      });
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  /**
   * Efetiva o envio consolidado ao Histórico de Saúde RM respeitando o Disjuntor.
   */
  async function handleSyncHistory() {
    if (!contratoAtivo) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await runChunkedHistorySync(contratoAtivo, folha, setProgress);
      if (res.disjuntorAcionado) {
        setBanner({
          type: "err",
          text: `Envio abortado pelo Disjuntor: ${res.motivoDisjuntor}`,
        });
      } else {
        setBanner({
          type: "ok",
          text: "Histórico de Saúde sincronizado no TOTVS RM.",
        });
      }
      setActiveTab("analitica");
      await loadData(contratoAtivo);
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao enviar Histórico.",
      });
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  /**
   * Efetiva o envio consolidado ao Envelope de Pagamento RM (Upsert Silencioso).
   */
  async function handleSyncEnvelope() {
    if (!contratoAtivo) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await runChunkedEnvelopeSync(contratoAtivo, folha, setProgress);
      if (res.disjuntorAcionado) {
        setBanner({
          type: "err",
          text: `Envelope abortado pelo Disjuntor: ${res.motivoDisjuntor}`,
        });
      } else {
        setBanner({
          type: "ok",
          text: "Movimentos injetados/atualizados no Envelope RM (PFMOVTEMP).",
        });
      }
      setActiveTab("analitica");
      await loadData(contratoAtivo);
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao enviar Envelope.",
      });
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  /**
   * Aciona o Botão de Pânico revertendo recibos do Envelope RM.
   */
  async function handlePanicRevert() {
    if (!contratoAtivo) return;
    setBusy(true);
    setBanner(null);
    try {
      await runChunkedPanicRevert(contratoAtivo, setProgress);
      setBanner({
        type: "ok",
        text: "Reversão transacional concluída. Registros retornaram ao Status 5.",
      });
      await loadData(contratoAtivo);
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao reverter envelope.",
      });
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  /**
   * Exclui integralmente a carga do contrato ativo da Staging.
   */
  async function handleDeleteContract() {
    if (!contratoAtivo) return;
    setBusy(true);
    setBanner(null);
    try {
      await deleteUnimedContract(contratoAtivo);
      setBanner({ type: "ok", text: `Fatura ${contratoAtivo} excluída.` });
      await loadData();
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao excluir fatura.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Carregando Agente Unimed...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho + Seletor de Lotes */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <HeartPulse className="h-6 w-6 text-emerald-600" />
            Coparticipação Unimed
          </h1>
          <p className="text-sm text-slate-500">
            Ingestão saneada, auditoria RM, Histórico de Saúde e Envelope da Folha.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {contratos.length > 0 && (
            <select
              value={contratoAtivo ?? ""}
              onChange={(e) => {
                setShowUpload(false);
                loadData(e.target.value);
              }}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-medium"
            >
              {contratos.map((c) => (
                <option key={c} value={c}>
                  Fatura / Contrato: {c}
                </option>
              ))}
            </select>
          )}

          {canExecute && (
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {showUpload ? "Fechar Upload" : "Nova Fatura (.xlsx)"}
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-sm font-medium ${
            banner.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {banner.text}
        </div>
      )}

      {outOfPlanNotice && (
        <PlanLimitNotice
          title={outOfPlanNotice.title}
          text={outOfPlanNotice.text}
          canManageBilling={canManageBilling}
        />
      )}

      <AuditProgress progress={progress} />

      {showUpload && canExecute && (
        <UploadDropzone
          uploading={busy}
          disabled={busy}
          onFileSelected={handleUpload}
        />
      )}

      {contratoAtivo && registros.length > 0 && (
        <>
          {/* Fileira 1: KPIs de Integração */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="Total na Planilha"
              qtd={kpis.totalQtd}
              val={kpis.totalVal}
              tone="slate"
            />
            <KpiCard
              title="Válidos / Integrados"
              qtd={kpis.sucessoQtd}
              val={kpis.sucessoVal}
              tone="emerald"
            />
            <KpiCard
              title="Pendentes / Alertas"
              qtd={kpis.alertaQtd}
              val={kpis.alertaVal}
              tone="amber"
            />
            <KpiCard
              title="Erros Críticos"
              qtd={kpis.erroQtd}
              val={kpis.erroVal}
              tone="red"
            />
          </div>

          {/* Fileira 2: Raio-X Financeiro por Situação RM */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <MiniSitCard label="Ativos RM" qtd={kpis.ativosQtd} val={kpis.ativosVal} />
            <MiniSitCard label="Férias" qtd={kpis.feriasQtd} val={kpis.feriasVal} />
            <MiniSitCard
              label="Afastados"
              qtd={kpis.afastadosQtd}
              val={kpis.afastadosVal}
            />
            <MiniSitCard
              label="Demitidos"
              qtd={kpis.demitidosQtd}
              val={kpis.demitidosVal}
              danger
            />
          </div>

          {/* Parâmetros da Folha + Barra de Comandos */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ano Comp.
                </label>
                <input
                  type="number"
                  value={folha.anoComp}
                  onChange={(e) =>
                    setFolha({ ...folha, anoComp: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Mês Comp.
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={folha.mesComp}
                  onChange={(e) =>
                    setFolha({ ...folha, mesComp: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Período
                </label>
                <input
                  type="number"
                  value={folha.nroPeriodo}
                  onChange={(e) =>
                    setFolha({ ...folha, nroPeriodo: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Data Pagto
                </label>
                <input
                  type="date"
                  value={folha.dtPagto}
                  onChange={(e) => setFolha({ ...folha, dtPagto: e.target.value })}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Evento Titular
                </label>
                <input
                  type="text"
                  value={folha.eventoTitular}
                  onChange={(e) =>
                    setFolha({ ...folha, eventoTitular: e.target.value })
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Evento Dependente
                </label>
                <input
                  type="text"
                  value={folha.eventoDependente}
                  onChange={(e) =>
                    setFolha({ ...folha, eventoDependente: e.target.value })
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                {canExecute && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleAudit}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      <Play className="h-3.5 w-3.5" />
                      1. Auditar no RM
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setActiveTab("preview-historico")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      2. Preview Histórico ({previewHistorico.length})
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setActiveTab("preview-envelope")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      3. Preview Envelope ({previewEnvelope.length})
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 ml-2">
                      <input
                        type="checkbox"
                        checked={folha.reprocessarErros}
                        onChange={(e) =>
                          setFolha({ ...folha, reprocessarErros: e.target.checked })
                        }
                      />
                      Reprocessar erros
                    </label>
                  </>
                )}
              </div>

              <PanicButton
                visible={canPanic}
                disabled={busy}
                hasEnvelopeRecords={hasEnvelopeRecords}
                onRevertEnvelope={handlePanicRevert}
                onDeleteContract={handleDeleteContract}
              />
            </div>
          </div>

          {/* Tabs Multi-Visão */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="flex flex-wrap border-b border-slate-200 bg-slate-50 px-3 pt-2 gap-1">
              {[
                { id: "analitica" as const, label: "Tabela Analítica", icon: Table2 },
                { id: "kanban" as const, label: "Kanban Esteira", icon: Kanban },
                {
                  id: "preview-historico" as const,
                  label: `Sintética Histórico (${previewHistorico.length})`,
                  icon: HeartPulse,
                },
                {
                  id: "preview-envelope" as const,
                  label: `Sintética Envelope (${previewEnvelope.length})`,
                  icon: Wallet,
                },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition ${
                      activeTab === t.id
                        ? "bg-white border-blue-600 text-blue-700"
                        : "border-transparent text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="p-4 overflow-x-auto">
              {activeTab === "analitica" && (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase">
                    <tr>
                      <th className="p-2.5">Col.</th>
                      <th className="p-2.5">Chapa</th>
                      <th className="p-2.5">Situação RM</th>
                      <th className="p-2.5">Dep.</th>
                      <th className="p-2.5">Beneficiário</th>
                      <th className="p-2.5">Evento</th>
                      <th className="p-2.5 text-right">Valor</th>
                      <th className="p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {registros.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="p-2.5">{r.erp_cod_empresa || "-"}</td>
                        <td className="p-2.5 font-semibold">
                          {r.erp_matricula || r.funcional_titular || "-"}
                        </td>
                        <td className="p-2.5">{getSituacaoRmLabel(r.erp_situac_fun)}</td>
                        <td className="p-2.5">{r.erp_nro_depend ?? "-"}</td>
                        <td className="p-2.5">
                          <div className="font-medium text-slate-900">
                            {r.nome_usou || r.nome_titular}
                          </div>
                          {r.motivo_erro && (
                            <div className="text-[11px] text-red-600 mt-0.5">
                              {r.motivo_erro}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5">{r.erp_evento || "-"}</td>
                        <td className="p-2.5 text-right font-semibold">
                          {formatBrl(r.coparticipacao_valor)}
                        </td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                            {getStatusIntegracaoLabel(r.status_integracao)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === "kanban" && (
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  {[
                    { title: "Carga Bruta", filter: (s: number) => s === 1 },
                    { title: "Auditado RM", filter: (s: number) => s === 2 || s === 3 },
                    { title: "Histórico OK", filter: (s: number) => s === 5 },
                    { title: "Envelope OK", filter: (s: number) => s === 7 },
                    {
                      title: "Erros Críticos",
                      filter: (s: number) => [4, 6, 8].includes(s),
                    },
                  ].map((col) => {
                    const items = registros.filter((r) =>
                      col.filter(r.status_integracao)
                    );
                    return (
                      <div
                        key={col.title}
                        className="bg-slate-50 rounded-xl p-3 border border-slate-200 max-h-130  overflow-y-auto space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-slate-700 pb-2 border-b border-slate-200">
                          <span>{col.title}</span>
                          <span className="px-2 py-0.5 rounded-full bg-white border text-[11px]">
                            {items.length}
                          </span>
                        </div>
                        {items.map((item) => (
                          <div
                            key={item.id}
                            className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs text-xs space-y-1"
                          >
                            <div className="font-semibold text-slate-900 truncate">
                              {item.nome_usou || item.nome_titular}
                            </div>
                            <div className="text-slate-500">
                              Chapa: {item.erp_matricula || item.funcional_titular || "-"}
                            </div>
                            <div className="font-bold text-emerald-700">
                              {formatBrl(item.coparticipacao_valor)}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}

              {(activeTab === "preview-historico" ||
                activeTab === "preview-envelope") && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-blue-50 border border-blue-200 p-3.5 rounded-xl">
                    <div className="text-xs text-blue-900">
                      <strong>Pré-visualização Map-Reduce:</strong> Confira os valores
                      consolidados antes de efetivar no TOTVS RM.
                    </div>
                    {canExecute && (
                      <button
                        type="button"
                        disabled={
                          busy ||
                          (activeTab === "preview-historico"
                            ? previewHistorico.length === 0
                            : previewEnvelope.length === 0)
                        }
                        onClick={
                          activeTab === "preview-historico"
                            ? handleSyncHistory
                            : handleSyncEnvelope
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {activeTab === "preview-historico"
                          ? "Efetivar Envio ao Histórico RM"
                          : "Injetar no Envelope RM"}
                      </button>
                    )}
                  </div>

                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 uppercase">
                      <tr>
                        <th className="p-2.5">Coligada</th>
                        <th className="p-2.5">Chapa</th>
                        {activeTab === "preview-historico" && (
                          <th className="p-2.5">Dependente</th>
                        )}
                        <th className="p-2.5">Evento RM</th>
                        <th className="p-2.5 text-center">Linhas Agrupadas</th>
                        <th className="p-2.5 text-right">Valor Consolidado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(activeTab === "preview-historico"
                        ? previewHistorico
                        : previewEnvelope
                      ).map((row) => (
                        <tr key={row.chave}>
                          <td className="p-2.5 font-semibold">{row.coligada}</td>
                          <td className="p-2.5 font-semibold">{row.chapa}</td>
                          {activeTab === "preview-historico" && (
                            <td className="p-2.5">{row.dependente}</td>
                          )}
                          <td className="p-2.5">{row.evento}</td>
                          <td className="p-2.5 text-center">{row.qtdLinhas}</td>
                          <td className="p-2.5 text-right font-bold text-emerald-700">
                            {formatBrl(row.valorTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Card de KPI principal (Fileira 1).
 */
function KpiCard({
  title,
  qtd,
  val,
  tone,
}: {
  title: string;
  qtd: number;
  val: number;
  tone: "slate" | "emerald" | "amber" | "red";
}) {
  const colors = {
    slate: "text-slate-900",
    emerald: "text-emerald-700",
    amber: "text-amber-700",
    red: "text-red-700",
  }[tone];

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <div className="text-xs font-semibold text-slate-500">{title}</div>
      <div className={`text-2xl font-bold mt-1 ${colors}`}>{qtd}</div>
      <div className="text-xs font-medium text-slate-600 mt-1">{formatBrl(val)}</div>
    </div>
  );
}

/**
 * Mini card do Raio-X por Situação RM (Fileira 2).
 */
function MiniSitCard({
  label,
  qtd,
  val,
  danger,
}: {
  label: string;
  qtd: number;
  val: number;
  danger?: boolean;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className="flex items-baseline justify-between mt-1">
        <span className={`text-lg font-bold ${danger ? "text-red-600" : "text-slate-900"}`}>
          {qtd}
        </span>
        <span className="text-xs font-semibold text-slate-600">{formatBrl(val)}</span>
      </div>
    </div>
  );
}