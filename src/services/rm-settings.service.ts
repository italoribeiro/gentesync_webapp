/**
 * =========================================================================================
 * ARQUIVO: src/services/rm-settings.service.ts
 * CAMADA:  Client Service (Onboarding & Configuração TOTVS RM)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Centraliza a comunicação HTTP do front-end com as rotas de Onboarding e Configuração
 * do TOTVS RM, mantendo os componentes React (.tsx) 100% focados em apresentação.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação dos métodos de onboarding, leitura, salvamento e teste RM.
 * =========================================================================================
 */

/**
 * Payload do formulário de Onboarding da organização.
 */
export interface OnboardingInput {
  organizationName: string;
  cnpj?: string;
}

/**
 * Estrutura de configuração RM trafegada entre o Wizard e o Backend.
 */
export interface RmSettingsDTO {
  hostUrl: string;
  authUser: string;
  authPass?: string;
  hasPasswordSaved?: boolean;
  rotaConsultaSql: string;
  codSentencaLookup: string;
  codColigadaLookup: number;
  codSistemaLookup: string;
  rotaFopAssistencia: string;
  rotaFopEnvelope: string;
  evtSaudeTitular: string;
  evtSaudeDependente: string;
  evtEnvelopeTitular: string;
  evtEnvelopeDependente: string;
  lastTestedAt?: string | null;
  updatedAt?: string | null;
}

/**
 * Resposta da leitura de configurações RM.
 */
export interface RmSettingsResponse {
  configured: boolean;
  role: string;
  settings: RmSettingsDTO | null;
}

/**
 * Resposta do teste de conectividade real com o TOTVS RM.
 */
export interface RmConnectionTestResult {
  status: "SUCESSO" | "ERRO";
  httpStatus?: number;
  latencyMs?: number;
  mensagem: string;
}

/**
 * Valores padrão sugeridos para acelerar o Wizard de primeiro acesso.
 */
export const DEFAULT_RM_SETTINGS: RmSettingsDTO = {
  hostUrl: "",
  authUser: "",
  authPass: "",
  hasPasswordSaved: false,
  rotaConsultaSql: "/api/framework/v1/consultaSQLServer/RealizaConsulta/",
  codSentencaLookup: "IR_ASU_003",
  codColigadaLookup: 1,
  codSistemaLookup: "G",
  rotaFopAssistencia: "/rmsrestdataserver/rest/FopHstAssistenciaSaudeData",
  rotaFopEnvelope: "/rmsrestdataserver/rest/FopLancExternoData",
  evtSaudeTitular: "",
  evtSaudeDependente: "",
  evtEnvelopeTitular: "",
  evtEnvelopeDependente: "",
};

/**
 * Cria a organização inicial do usuário autenticado (papel `owner`).
 *
 * @param input Nome da empresa e CNPJ opcional
 * @returns UUID da organização criada
 */
export async function completeTenantOnboarding(
  input: OnboardingInput
): Promise<{ organizationId: string; mensagem: string }> {
  const res = await fetch("/api/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.mensagem || "Erro ao concluir cadastro da empresa.");
  }

  return data;
}

/**
 * Busca a configuração RM atual da organização (senha sempre mascarada).
 */
export async function fetchRmSettings(): Promise<RmSettingsResponse> {
  const res = await fetch("/api/settings/rm", {
    method: "GET",
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.mensagem || "Erro ao carregar configurações RM.");
  }

  return data as RmSettingsResponse;
}

/**
 * Salva ou atualiza as configurações e credenciais do TOTVS RM.
 *
 * @param settings Dados preenchidos no Wizard
 */
export async function saveRmSettings(
  settings: RmSettingsDTO
): Promise<{ mensagem: string }> {
  const res = await fetch("/api/settings/rm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.mensagem || "Erro ao salvar configurações RM.");
  }

  return data;
}

/**
 * Executa teste real de conexão e autenticação contra o servidor TOTVS RM.
 *
 * @param settings Credenciais e URL informadas no Wizard
 */
export async function testRmConnection(
  settings: RmSettingsDTO
): Promise<RmConnectionTestResult> {
  const res = await fetch("/api/settings/rm/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });

  const data = await res.json();
  return data as RmConnectionTestResult;
}