/**
 * =========================================================================================
 * ARQUIVO: src/services/admin.service.ts
 * CAMADA:  Client Service (Painel de Administração)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cliente HTTP tipado das telas `/admin`. As rotas devolvem `{ status, data }`; em erro,
 * `{ mensagem }`. Os tipos de dados vêm dos módulos do servidor (somente tipos, sem código).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consome: `/api/admin/{overview,settings,plans,clients,clients/[id],clients/[id]/sync,clients/[id]/support,monitor}`
 * - Consumido por: `src/app/admin/**`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: `enterClientSupport` (entrar no sistema do cliente).
 * =========================================================================================
 */

import type { PlatformOverview } from "@/modules/admin/overview";
import type { AdminSettingView } from "@/lib/admin/settings";
import type { AdminPlanView, PlanPatch, PriceChangeReport } from "@/lib/admin/plans";
import type { AdminClientDetail, AdminClientRow } from "@/lib/admin/clients";
import type { BillingMonitorData } from "@/lib/admin/monitor";
import type { SyncResult } from "@/lib/billing/sync";

export type {
  AdminClientDetail,
  AdminClientRow,
  AdminPlanView,
  AdminSettingView,
  BillingMonitorData,
  PlatformOverview,
  PriceChangeReport,
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.mensagem || "Falha na operação do painel.");
  }

  return payload.data as T;
}

export const fetchAdminOverview = () => call<PlatformOverview>("/api/admin/overview");

export const fetchAdminSettings = () => call<AdminSettingView[]>("/api/admin/settings");

export const saveAdminSetting = (key: string, value: number, reason: string) =>
  call<AdminSettingView>("/api/admin/settings", {
    method: "PATCH",
    body: JSON.stringify({ key, value, reason: reason || undefined }),
  });

export const fetchAdminPlans = () => call<AdminPlanView[]>("/api/admin/plans");

export const saveAdminPlan = (code: string, patch: PlanPatch, reason: string) =>
  call<{ plan: AdminPlanView; priceReport: PriceChangeReport | null }>("/api/admin/plans", {
    method: "PATCH",
    body: JSON.stringify({ code, ...patch, reason: reason || undefined }),
  });

export const fetchAdminClients = (search: string) =>
  call<AdminClientRow[]>(`/api/admin/clients${search ? `?q=${encodeURIComponent(search)}` : ""}`);

export const fetchAdminClient = (id: string) =>
  call<AdminClientDetail>(`/api/admin/clients/${encodeURIComponent(id)}`);

export const syncAdminClient = (id: string) =>
  call<SyncResult>(`/api/admin/clients/${encodeURIComponent(id)}/sync`, { method: "POST" });

export const enterClientSupport = (id: string) =>
  call<{ expiresAt: string | null; organizationName: string }>(
    `/api/admin/clients/${encodeURIComponent(id)}/support`,
    { method: "POST" }
  );

export const fetchBillingMonitor = () => call<BillingMonitorData>("/api/admin/monitor");
