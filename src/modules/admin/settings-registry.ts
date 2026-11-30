/**
 * =========================================================================================
 * ARQUIVO: src/modules/admin/settings-registry.ts
 * CAMADA:  Domain / Regra Pura (Parâmetros da Plataforma)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Catálogo dos parâmetros editáveis no painel de administração (`billing_settings`): rótulo,
 * explicação, unidade, valor padrão e faixa válida. Só chaves deste catálogo podem ser editadas
 * pelo painel, e o valor é validado aqui antes de gravar. O valor padrão é usado quando a linha
 * não existe ou está inválida no banco.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/lib/billing/settings.ts`, `src/lib/admin/settings.ts`, tela `/admin/settings`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação (carência, vidas da carga grátis e prazo do 1º vencimento).
 * =========================================================================================
 */

export type PlatformSettingKey = "grace_days_past_due" | "free_load_max_lives" | "first_due_days";

export interface PlatformSettingDefinition {
  key: PlatformSettingKey;
  label: string;
  help: string;
  unit: string;
  defaultValue: number;
  min: number;
  max: number;
}

export const PLATFORM_SETTINGS: readonly PlatformSettingDefinition[] = [
  {
    key: "free_load_max_lives",
    label: "Vidas da carga gratuita",
    help: "Quantas vidas a carga gratuita processa. Acima disso, as vidas ficam \"Fora do plano\".",
    unit: "vidas",
    defaultValue: 50,
    min: 1,
    max: 100000,
  },
  {
    key: "grace_days_past_due",
    label: "Carência após o vencimento",
    help: "Dias que o módulo continua liberado depois de uma cobrança vencer, antes do bloqueio.",
    unit: "dias",
    defaultValue: 5,
    min: 0,
    max: 60,
  },
  {
    key: "first_due_days",
    label: "Prazo do 1º vencimento",
    help: "Dias entre a assinatura e o vencimento da primeira cobrança (tempo para pagar o boleto).",
    unit: "dias",
    defaultValue: 3,
    min: 1,
    max: 30,
  },
];

/**
 * Definição de um parâmetro (nula se a chave não for editável).
 */
export function settingDefinition(key: string): PlatformSettingDefinition | null {
  return PLATFORM_SETTINGS.find((setting) => setting.key === key) ?? null;
}

/**
 * Valor efetivo de um parâmetro a partir do texto gravado no banco (padrão se ausente/inválido).
 */
export function effectiveSettingValue(key: PlatformSettingKey, stored: string | null | undefined): number {
  const definition = settingDefinition(key);
  const fallback = definition?.defaultValue ?? 0;
  if (stored === null || stored === undefined || stored.trim() === "") return fallback;
  const parsed = Number(stored);
  if (!Number.isInteger(parsed)) return fallback;
  if (definition && (parsed < definition.min || parsed > definition.max)) return fallback;
  return parsed;
}

/**
 * Valida um novo valor vindo do painel.
 *
 * @returns Mensagem de erro, ou nulo quando válido
 */
export function validateSettingValue(key: string, value: unknown): string | null {
  const definition = settingDefinition(key);
  if (!definition) return "Parâmetro desconhecido.";
  if (typeof value !== "number" || !Number.isInteger(value)) return "Informe um número inteiro.";
  if (value < definition.min || value > definition.max) {
    return `Informe um valor entre ${definition.min} e ${definition.max} ${definition.unit}.`;
  }
  return null;
}
