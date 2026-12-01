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
 * - [30/11/2026] v1.1.0: `enterClientSupport` (entrar no sistema do cliente); ações comerciais
 *   (desconto, cortesia, carga grátis extra).
 * =========================================================================================
 */

import type { PlatformOverview } from "@/modules/admin/overview";
import type { AdminSettingView } from "@/lib/admin/settings";
import type { AdminPlanView, PlanInput, PlanPatch, PriceChangeReport } from "@/lib/admin/plans";
import type { PlanCardView } from "@/modules/billing/plan-catalog";
import type { AdminCampaignView, CampaignInput } from "@/lib/admin/campaigns";
import type { AdminCouponView, CouponInput } from "@/lib/admin/coupons";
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
  PlanInput,
  PlanCardView,
  AdminCampaignView,
  AdminCouponView,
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

export const fetchAdminPlans = (includeArchived = false) =>
  call<{ plans: AdminPlanView[]; ranges: { code: string; label: string }[] }>(
    `/api/admin/plans${includeArchived ? "?archived=1" : ""}`
  );

export const createAdminPlan = (input: PlanInput, reason: string) =>
  call<AdminPlanView>("/api/admin/plans", {
    method: "POST",
    body: JSON.stringify({ ...input, reason: reason || undefined }),
  });

export const saveAdminPlan = (code: string, patch: PlanPatch, reason: string) =>
  call<{ plan: AdminPlanView; priceReport: PriceChangeReport | null }>("/api/admin/plans", {
    method: "PATCH",
    body: JSON.stringify({ code, ...patch, reason: reason || undefined }),
  });

export const runAdminPlanAction = (
  code: string,
  action: "duplicate" | "move" | "archive" | "restore",
  extra: { direction?: "up" | "down"; reason?: string } = {}
) =>
  call<unknown>(`/api/admin/plans/${encodeURIComponent(code)}`, {
    method: "POST",
    body: JSON.stringify({ action, ...extra }),
  });

export const deleteAdminPlan = (code: string) =>
  call<{ deleted: boolean }>(`/api/admin/plans/${encodeURIComponent(code)}`, { method: "DELETE" });

export const fetchPlanPreview = () => call<PlanCardView[]>("/api/admin/plans/preview");

export const setClientPlanAssignment = (id: string, code: string, assigned: boolean) =>
  call<{ assigned: boolean }>(`/api/admin/clients/${encodeURIComponent(id)}/plans`, {
    method: "POST",
    body: JSON.stringify({ code, assigned }),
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

const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export const createClientDiscount = (
  id: string,
  body: { kind: "percent" | "fixed"; value: number; months: number | null; applyToOpenInvoice: boolean; reason?: string }
) => post<{ startsOn: string; endsOn: string | null }>(`/api/admin/clients/${encodeURIComponent(id)}/discounts`, body);

export const endClientDiscount = (id: string, discountId: string, reason?: string) =>
  post<{ endsOn: string }>(
    `/api/admin/clients/${encodeURIComponent(id)}/discounts/${encodeURIComponent(discountId)}/end`,
    { reason }
  );

export const grantClientCourtesy = (id: string, body: { untilDate: string; planCode: string; reason?: string }) =>
  post<{ courtesyUntil: string }>(`/api/admin/clients/${encodeURIComponent(id)}/courtesy`, body);

export const endClientCourtesy = (id: string, reason?: string) =>
  post<{ nextDueDate: string | null }>(`/api/admin/clients/${encodeURIComponent(id)}/courtesy/end`, { reason });

export const grantClientFreeLoad = (id: string, body: { maxLives: number; reason?: string }) =>
  post<{ round: number; maxLives: number }>(`/api/admin/clients/${encodeURIComponent(id)}/free-load`, body);

export const fetchAdminCampaigns = () => call<AdminCampaignView[]>("/api/admin/campaigns");

export const createAdminCampaign = (input: Omit<CampaignInput, "reason"> & { reason?: string }) =>
  call<{ campaign: AdminCampaignView; appliedToExisting: number }>("/api/admin/campaigns", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const endAdminCampaign = (id: string, reason?: string) =>
  call<{ canceledScheduled: number }>(`/api/admin/campaigns/${encodeURIComponent(id)}/end`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });

export const fetchAdminCoupons = () => call<AdminCouponView[]>("/api/admin/coupons");

export const createAdminCoupon = (input: Omit<CouponInput, "reason"> & { reason?: string }) =>
  call<AdminCouponView>("/api/admin/coupons", { method: "POST", body: JSON.stringify(input) });

export const setAdminCouponActive = (id: string, isActive: boolean) =>
  call<{ isActive: boolean }>(`/api/admin/coupons/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });

export const deleteAdminCoupon = (id: string) =>
  call<{ deleted: boolean }>(`/api/admin/coupons/${encodeURIComponent(id)}`, { method: "DELETE" });

export type AdminPlanChangeMode = "customer_rules" | "immediate_free" | "next_cycle";

export const changeClientPlan = (id: string, body: { planCode: string; mode: AdminPlanChangeMode; preview?: boolean; reason?: string }) =>
  call<{ message: string; prorationCents: number; effectiveOn: string; mode: string; toPlan: { name: string } }>(
    `/api/admin/clients/${encodeURIComponent(id)}/plan-change`,
    { method: "POST", body: JSON.stringify(body) }
  );

export const cancelClientPlanChange = (id: string) =>
  call<{ canceled: boolean }>(`/api/admin/clients/${encodeURIComponent(id)}/plan-change`, { method: "DELETE" });

export const fetchBillingMonitor = () => call<BillingMonitorData>("/api/admin/monitor");
