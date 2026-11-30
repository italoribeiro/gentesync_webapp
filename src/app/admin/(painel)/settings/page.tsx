"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/settings/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Parâmetros)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Parâmetros da plataforma (catálogo em `modules/admin/settings-registry.ts`): vidas da carga
 * gratuita, carência após o vencimento e prazo do 1º vencimento. Cada parâmetro é salvo
 * separadamente, com motivo opcional; o servidor valida a faixa e registra na auditoria.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `components/SettingRow.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { AlertBanner } from "@/components/alert-banner";
import { PageHeader } from "@/components/page-header";
import { fetchAdminSettings, saveAdminSetting } from "@/services/admin.service";
import { useAdminData } from "../use-admin-data";
import { SettingRow } from "./components/SettingRow";

export default function AdminSettingsPage() {
  const { data, error, loading, reload } = useAdminData(fetchAdminSettings);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleSave(key: string, value: number, reason: string) {
    setSavingKey(key);
    setNotice(null);
    try {
      const saved = await saveAdminSetting(key, value, reason);
      setNotice({ ok: true, text: `${saved.label}: ${saved.value} ${saved.unit}.` });
      reload();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Falha ao salvar." });
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Parâmetros" description="Regras gerais de cobrança e uso, válidas para todas as empresas." />
      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && <AlertBanner variant={notice.ok ? "success" : "error"}>{notice.text}</AlertBanner>}
      {loading && !data && <p className="text-sm text-slate-500">Carregando...</p>}
      <div className="space-y-4">
        {(data ?? []).map((setting) => (
          <SettingRow
            key={`${setting.key}-${setting.value}`}
            setting={setting}
            saving={savingKey === setting.key}
            onSave={(value, reason) => handleSave(setting.key, value, reason)}
          />
        ))}
      </div>
    </div>
  );
}
