/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/map-reduce.ts
 * CAMADA:  Domain / Business Logic (Consolidação Financeira Map-Reduce)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Agrupa registros analíticos da tabela `unimed_staging` pelas chaves primárias canônicas
 * dos DataServers do TOTVS RM (Histórico de Saúde e Envelope de Pagamento), garantindo
 * somatório financeiro exato em centavos (evitando erros de float IEEE 754).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração dos motores Map-Reduce de UnimedHealthHistorySyncService
 *   e UnimedPayEnvelopeSyncService para TypeScript puro.
 * =========================================================================================
 */

import { RmConnectionConfig } from "@/lib/rm/client";
import { RmHealthHistoryPayload } from "@/lib/rm/health-history";
import { RmPayEnvelopePayload } from "@/lib/rm/pay-envelope";

/**
 * Registro mínimo da tabela `unimed_staging` necessário para consolidação Map-Reduce.
 */
export interface UnimedStagingRecord {
  id: number;
  erp_cod_empresa: string | null;
  erp_matricula: string | null;
  erp_nro_depend: string | null;
  erp_evento: string | null;
  coparticipacao_valor: number;
}

/**
 * Contexto de competência informado pelo usuário na tela para envio ao Histórico de Saúde.
 */
export interface HealthHistorySyncContext {
  anoComp: number;
  mesComp: number;
  nroPeriodo: number;
  tipoValor?: number;
  dtPagto: string;
  codEventoTitular?: string;
  codEventoDependente?: string;
  codEventoFallback?: string;
}

/**
 * Contexto de competência informado pelo usuário na tela para envio ao Envelope (PFMOVTEMP).
 */
export interface PayEnvelopeSyncContext {
  anoComp: number;
  mesComp: number;
  dataInclusao: string;
  codEventoTitular?: string;
  codEventoDependente?: string;
  codEventoFallback?: string;
}

/**
 * Grupo consolidado pronto para 1 único POST no DataServer de Histórico de Saúde.
 */
export interface ConsolidatedHealthGroup {
  chavePk: string;
  stagingIds: number[];
  payload: RmHealthHistoryPayload;
}

/**
 * Grupo consolidado pronto para 1 único POST/PUT no DataServer de Envelope de Pagamento.
 */
export interface ConsolidatedEnvelopeGroup {
  chavePk: string;
  stagingIds: number[];
  payload: RmPayEnvelopePayload;
}

/**
 * Soma um array de valores decimais utilizando aritmética inteira em centavos.
 *
 * @param valores Lista de valores em reais
 * @returns Total exato com 2 casas decimais
 */
export function somarValoresEmCentavos(valores: number[]): number {
  const totalCentavos = valores.reduce((acc, val) => {
    const num = Number(val) || 0;
    return acc + Math.round(num * 100);
  }, 0);
  return totalCentavos / 100;
}

/**
 * Resolve o código do evento de Histórico de Saúde seguindo a prioridade de negócio:
 * 1. Evento persistido na Staging durante a Auditoria (`erp_evento`)
 * 2. Evento informado na tela (Titular vs Dependente)
 * 3. Evento padrão salvo na configuração RM da organização
 * 4. Fallback legado
 */
export function resolverEventoSaude(
  linha: UnimedStagingRecord,
  nroDepend: number,
  contexto: HealthHistorySyncContext,
  config: RmConnectionConfig
): string {
  if (linha.erp_evento && linha.erp_evento.trim().length > 0) {
    return linha.erp_evento.trim();
  }

  const isTitular = nroDepend === 0;
  if (isTitular) {
    if (contexto.codEventoTitular?.trim()) return contexto.codEventoTitular.trim();
    if (config.evtSaudeTitular?.trim()) return config.evtSaudeTitular.trim();
  } else {
    if (contexto.codEventoDependente?.trim()) return contexto.codEventoDependente.trim();
    if (config.evtSaudeDependente?.trim()) return config.evtSaudeDependente.trim();
  }

  return contexto.codEventoFallback?.trim() ?? "";
}

/**
 * Resolve o código do evento de Envelope de Pagamento (PFMOVTEMP) para Titular vs Dependente.
 */
export function resolverEventoEnvelope(
  nroDepend: number,
  contexto: PayEnvelopeSyncContext,
  config: RmConnectionConfig
): string {
  const isTitular = nroDepend === 0;
  if (isTitular) {
    if (contexto.codEventoTitular?.trim()) return contexto.codEventoTitular.trim();
    if (config.evtEnvelopeTitular?.trim()) return config.evtEnvelopeTitular.trim();
  } else {
    if (contexto.codEventoDependente?.trim()) return contexto.codEventoDependente.trim();
    if (config.evtEnvelopeDependente?.trim()) return config.evtEnvelopeDependente.trim();
  }

  return contexto.codEventoFallback?.trim() ?? "";
}

/**
 * Executa o Map-Reduce para o Histórico de Saúde (`FopHstAssistenciaSaudeData`).
 * Agrupa por: COLIGADA$_$CHAPA$_$ANO$_$MES$_$PERIODO$_$DEPENDENTE$_$EVENTO$_$TIPOVALOR
 *
 * @param linhas Registros elegíveis da tabela `unimed_staging`
 * @param contexto Parâmetros de competência da folha
 * @param config Configuração RM ativa da organização
 * @returns Lista de grupos consolidados prontos para envio em lotes
 */
export function consolidarParaHistoricoSaude(
  linhas: UnimedStagingRecord[],
  contexto: HealthHistorySyncContext,
  config: RmConnectionConfig
): ConsolidatedHealthGroup[] {
  const tipoValor = contexto.tipoValor ?? 0;
  const mapa = new Map<string, UnimedStagingRecord[]>();

  for (const linha of linhas) {
    const coligada = linha.erp_cod_empresa?.trim() || "1";
    const chapa = linha.erp_matricula?.trim() || "";
    const dependente = linha.erp_nro_depend?.trim()
      ? parseInt(linha.erp_nro_depend.trim(), 10)
      : 0;
    const evento = resolverEventoSaude(linha, dependente, contexto, config);

    const pk = `${coligada}$_$${chapa}$_$${contexto.anoComp}$_$${contexto.mesComp}$_$${contexto.nroPeriodo}$_$${dependente}$_$${evento}$_$${tipoValor}`;

    const grupo = mapa.get(pk) ?? [];
    grupo.push(linha);
    mapa.set(pk, grupo);
  }

  const resultado: ConsolidatedHealthGroup[] = [];

  for (const [chavePk, linhasDoGrupo] of mapa.entries()) {
    const base = linhasDoGrupo[0];
    const coligada = parseInt(base.erp_cod_empresa?.trim() || "1", 10);
    const chapa = base.erp_matricula?.trim() || "";
    const dependente = base.erp_nro_depend?.trim()
      ? parseInt(base.erp_nro_depend.trim(), 10)
      : 0;
    const evento = resolverEventoSaude(base, dependente, contexto, config);

    const valorTotal = somarValoresEmCentavos(
      linhasDoGrupo.map((l) => l.coparticipacao_valor)
    );

    resultado.push({
      chavePk,
      stagingIds: linhasDoGrupo.map((l) => l.id),
      payload: {
        CODCOLIGADA: coligada,
        CHAPA: chapa,
        NRODEPEND: dependente,
        ANOCOMP: contexto.anoComp,
        MESCOMP: contexto.mesComp,
        NROPERIODO: contexto.nroPeriodo,
        TIPOVALOR: tipoValor,
        DTPAGTO: contexto.dtPagto,
        CODEVENTO: evento,
        VALOR: valorTotal,
        VALORORIGINAL: valorTotal,
        FOIALTERADO: 0,
      },
    });
  }

  return resultado;
}

/**
 * Executa o Map-Reduce para o Envelope de Pagamento (`FopLancExternoData` / PFMOVTEMP).
 * Agrupa por: COLIGADA$_$CHAPA$_$CODEVENTO
 *
 * @param linhas Registros elegíveis (Status 5 - Histórico OK) da tabela `unimed_staging`
 * @param contexto Parâmetros de competência da folha
 * @param config Configuração RM ativa da organização
 * @returns Lista de grupos consolidados prontos para envio via Upsert
 */
export function consolidarParaEnvelope(
  linhas: UnimedStagingRecord[],
  contexto: PayEnvelopeSyncContext,
  config: RmConnectionConfig
): ConsolidatedEnvelopeGroup[] {
  const mapa = new Map<string, UnimedStagingRecord[]>();

  for (const linha of linhas) {
    const coligada = linha.erp_cod_empresa?.trim() || "1";
    const chapa = linha.erp_matricula?.trim() || "";
    const dependente = linha.erp_nro_depend?.trim()
      ? parseInt(linha.erp_nro_depend.trim(), 10)
      : 0;
    const evento = resolverEventoEnvelope(dependente, contexto, config);

    const pk = `${coligada}$_$${chapa}$_$${evento}`;
    const grupo = mapa.get(pk) ?? [];
    grupo.push(linha);
    mapa.set(pk, grupo);
  }

  const resultado: ConsolidatedEnvelopeGroup[] = [];

  for (const [chavePk, linhasDoGrupo] of mapa.entries()) {
    const base = linhasDoGrupo[0];
    const coligada = parseInt(base.erp_cod_empresa?.trim() || "1", 10);
    const chapa = base.erp_matricula?.trim() || "";
    const dependente = base.erp_nro_depend?.trim()
      ? parseInt(base.erp_nro_depend.trim(), 10)
      : 0;
    const evento = resolverEventoEnvelope(dependente, contexto, config);

    const valorTotal = somarValoresEmCentavos(
      linhasDoGrupo.map((l) => l.coparticipacao_valor)
    );

    resultado.push({
      chavePk,
      stagingIds: linhasDoGrupo.map((l) => l.id),
      payload: {
        CODCOLIGADA: coligada,
        CHAPA: chapa,
        CODEVENTO: evento,
        VALOR: valorTotal,
        ANOCOMP: contexto.anoComp,
        MESCOMP: contexto.mesComp,
        DATAINCLUSAO: contexto.dataInclusao,
        IDMOVTEMP: -1,
      },
    });
  }

  return resultado;
}