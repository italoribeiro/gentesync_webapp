/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/settings.ts
 * CAMADA:  Core / Billing (Leitura de Parâmetros)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Lê um parâmetro de `billing_settings` e devolve o valor efetivo (padrão do catálogo quando a
 * linha não existe ou é inválida). Os parâmetros são editados no painel de administração.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/modules/admin/settings-registry.ts`
 * - Consumido por: `src/lib/billing/checkout.ts`, `src/lib/plan-usage.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import {
  effectiveSettingValue,
  type PlatformSettingKey,
} from "@/modules/admin/settings-registry";

/**
 * Valor efetivo de um parâmetro.
 */
export async function readPlatformSetting(key: PlatformSettingKey): Promise<number> {
  const { data, error } = await createAdminClient()
    .from("billing_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();

  if (error) {
    console.error(`[GenteSync][Settings] Falha ao ler ${key}; usando o padrão.`, error);
  }

  return effectiveSettingValue(key, data?.value as string | undefined);
}
