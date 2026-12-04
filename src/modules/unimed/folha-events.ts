/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/folha-events.ts
 * CAMADA:  Domain / Agente Unimed (Eventos da Folha)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Os eventos enviados ao TOTVS RM vêm SÓ da Conexão RM ("3. Eventos da Folha" em /settings/rm):
 * - Auditoria e Histórico de Saúde: evento de saúde do titular ou do dependente.
 * - Envelope de Pagamento: evento de envelope do titular ou do dependente.
 * A tela do agente mostra os quatro, só para leitura; as rotas ignoram qualquer evento vindo do
 * navegador. Sem o evento cadastrado, a etapa é recusada (antes um evento vazio ou digitado na tela
 * ia para o RM). Funções puras.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `api/agents/unimed/{staging,audit-chunk,sync-history-chunk,sync-envelope-chunk}`,
 *   `services/unimed-agent.service.ts` (prévias), `agents/unimed-copart/page.tsx`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

export interface FolhaEvents {
  saudeTitular: string | null;
  saudeDependente: string | null;
  envelopeTitular: string | null;
  envelopeDependente: string | null;
}

/** Etapa que precisa dos eventos: auditoria/histórico usam os de saúde; envelope, os de envelope. */
export type FolhaEventStage = "saude" | "envelope";

const LABELS: Record<keyof FolhaEvents, string> = {
  saudeTitular: "Histórico Saúde (Titular)",
  saudeDependente: "Histórico Saúde (Dependente)",
  envelopeTitular: "Envelope Folha (Titular)",
  envelopeDependente: "Envelope Folha (Dependente)",
};

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/**
 * Eventos a partir da configuração da Conexão RM (`evtSaudeTitular`...).
 */
export function folhaEventsOf(config: {
  evtSaudeTitular?: string | null;
  evtSaudeDependente?: string | null;
  evtEnvelopeTitular?: string | null;
  evtEnvelopeDependente?: string | null;
}): FolhaEvents {
  return {
    saudeTitular: clean(config.evtSaudeTitular),
    saudeDependente: clean(config.evtSaudeDependente),
    envelopeTitular: clean(config.evtEnvelopeTitular),
    envelopeDependente: clean(config.evtEnvelopeDependente),
  };
}

/**
 * Nomes dos eventos que faltam para a etapa (vazio = pode seguir).
 */
export function missingFolhaEvents(events: FolhaEvents, stage: FolhaEventStage): string[] {
  const keys: (keyof FolhaEvents)[] =
    stage === "saude" ? ["saudeTitular", "saudeDependente"] : ["envelopeTitular", "envelopeDependente"];
  return keys.filter((key) => !events[key]).map((key) => LABELS[key]);
}

/**
 * Mensagem para o usuário quando faltam eventos.
 */
export function missingFolhaEventsMessage(missing: string[]): string {
  return `Cadastre em Conexão RM > Eventos da Folha: ${missing.join(", ")}.`;
}
