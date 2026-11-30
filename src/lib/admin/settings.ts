/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/settings.ts
 * CAMADA:  Core / Administração (Parâmetros da Plataforma)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Lista e altera os parâmetros do catálogo (`modules/admin/settings-registry.ts`) gravados em
 * `billing_settings`. Toda alteração é validada pelo catálogo e auditada. Aumentar as vidas da
 * carga gratuita readmite linhas "Fora do plano" das empresas que ainda estão na carga grátis
 * (a readmissão roda nas próximas importações e mudanças de assinatura).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabela: `billing_settings`
 * - Consumido por: `src/app/api/admin/settings/route.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import {
  effectiveSettingValue,
  PLATFORM_SETTINGS,
  settingDefinition,
  validateSettingValue,
  type PlatformSettingDefinition,
} from "@/modules/admin/settings-registry";

export interface AdminSettingView extends PlatformSettingDefinition {
  value: number;
  updatedAt: string | null;
}

/**
 * Parâmetros editáveis com o valor efetivo.
 */
export async function listPlatformSettings(): Promise<AdminSettingView[]> {
  const { data, error } = await createAdminClient()
    .from("billing_settings")
    .select("key, value, updated_at")
    .in(
      "key",
      PLATFORM_SETTINGS.map((setting) => setting.key)
    );

  if (error) throw error;

  return PLATFORM_SETTINGS.map((definition) => {
    const row = (data ?? []).find((item) => item.key === definition.key);
    return {
      ...definition,
      value: effectiveSettingValue(definition.key, row?.value as string | undefined),
      updatedAt: (row?.updated_at as string | undefined) ?? null,
    };
  });
}

/**
 * Altera um parâmetro (validado pelo catálogo) e registra na auditoria.
 *
 * @throws {BillingError} 422 quando o valor é inválido
 */
export async function updatePlatformSetting(
  admin: PlatformAdminContext,
  key: string,
  value: number,
  reason: string | null
): Promise<AdminSettingView> {
  const problem = validateSettingValue(key, value);
  const definition = settingDefinition(key);
  if (problem || !definition) throw new BillingError(problem ?? "Parâmetro desconhecido.", 422);

  const client = createAdminClient();
  const { data: before } = await client
    .from("billing_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();

  const { data, error } = await client
    .from("billing_settings")
    .upsert({ key, value: String(value), description: definition.help }, { onConflict: "key" })
    .select("updated_at")
    .single();

  if (error) throw error;

  await recordAdminAction(admin, {
    action: "setting.update",
    targetType: "billing_setting",
    targetId: key,
    before: { value: (before?.value as string | undefined) ?? null },
    after: { value: String(value) },
    reason,
  });

  return { ...definition, value, updatedAt: data.updated_at as string };
}
