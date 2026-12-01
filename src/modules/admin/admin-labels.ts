/**
 * =========================================================================================
 * ARQUIVO: src/modules/admin/admin-labels.ts
 * CAMADA:  Domain / Apresentação (Textos e Tons do Painel de Administração)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Rótulos e tons das situações exibidas no painel (assinatura, carga grátis, execução, webhook),
 * itens do menu do painel e formatadores de data. Somente dados e funções puras.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/app/admin/**`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: Textos de desconto (valor, situação, último dia coberto).
 * =========================================================================================
 */

import type { StatusPillTone } from "@/components/status-pill";

export interface Presentation {
  label: string;
  tone: StatusPillTone;
}

const SUBSCRIPTION: Record<string, Presentation> = {
  active: { label: "Ativa", tone: "success" },
  pending: { label: "Aguardando pagamento", tone: "info" },
  past_due: { label: "Em atraso", tone: "danger" },
  canceled: { label: "Cancelada", tone: "neutral" },
  inactive: { label: "Sem assinatura", tone: "neutral" },
};

/** Situação da assinatura (nula = a empresa nunca iniciou assinatura). */
export function subscriptionPresentation(status: string | null, provider?: string | null): Presentation {
  if (!status) return { label: "Sem assinatura", tone: "neutral" };
  const base = SUBSCRIPTION[status] ?? { label: status, tone: "neutral" as StatusPillTone };
  if (status === "active" && provider && provider !== "asaas") {
    return { label: "Ativa (manual)", tone: "warning" };
  }
  return base;
}

const FREE_LOAD: Record<string, Presentation> = {
  available: { label: "Carga grátis disponível", tone: "info" },
  in_progress: { label: "Carga grátis em andamento", tone: "warning" },
  used: { label: "Carga grátis usada", tone: "neutral" },
};

export function freeLoadPresentation(situation: string): Presentation {
  return FREE_LOAD[situation] ?? { label: situation, tone: "neutral" };
}

const RUN: Record<string, Presentation> = {
  uploaded: { label: "Importada", tone: "neutral" },
  audited: { label: "Auditada", tone: "info" },
  history_synced: { label: "Histórico gravado", tone: "info" },
  completed: { label: "Concluída", tone: "success" },
  error: { label: "Com erro", tone: "danger" },
};

export function runPresentation(status: string): Presentation {
  return RUN[status] ?? { label: status, tone: "neutral" };
}

/** Situação do processamento de um webhook. */
export function eventPresentation(event: {
  processed_at: string | null;
  processing_error: string | null;
}): Presentation {
  if (event.processing_error) return { label: "Falhou", tone: "danger" };
  if (event.processed_at) return { label: "Processado", tone: "success" };
  return { label: "Pendente", tone: "warning" };
}

/** Itens do menu do painel. */
export const ADMIN_NAV = [
  { href: "/admin", label: "Visão geral" },
  { href: "/admin/clients", label: "Clientes" },
  { href: "/admin/plans", label: "Planos e promoções" },
  { href: "/admin/settings", label: "Parâmetros" },
  { href: "/admin/billing", label: "Controle do Asaas" },
  { href: "/admin/security", label: "Autenticadores" },
] as const;

/** Data/hora ISO em pt-BR no fuso de São Paulo (traço quando vazia). */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}

/** Data `AAAA-MM-DD` (ou ISO) em pt-BR, sem deslocamento de fuso para datas puras. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/** CNPJ com máscara (texto original quando não tem 14 dígitos). */
export function formatCnpj(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length !== 14) return value ?? "—";
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

/** Descrição curta do valor do desconto ("20%" ou "R$ 30,00"). */
export function discountValueLabel(rule: {
  kind: "percent" | "fixed" | "price";
  percentOff: number | null;
  amountOffCents: number | null;
  priceCents?: number | null;
}): string {
  if (rule.kind === "price") {
    return `por ${((rule.priceCents ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`;
  }
  if (rule.kind === "percent") {
    return `${(rule.percentOff ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  }
  return ((rule.amountOffCents ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Último dia coberto de uma janela [início, fim) — o fim é exclusivo. */
export function lastCoveredDay(endExclusive: string): string {
  const [year, month, day] = endExclusive.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

const DISCOUNT_SITUATION: Record<string, Presentation> = {
  scheduled: { label: "Agendado", tone: "info" },
  active: { label: "Em vigor", tone: "success" },
  ended: { label: "Encerrado", tone: "neutral" },
};

export function discountSituationPresentation(situation: string): Presentation {
  return DISCOUNT_SITUATION[situation] ?? { label: situation, tone: "neutral" };
}
/** Origem de um desconto da empresa. */
export const DISCOUNT_SOURCE_LABEL: Record<string, string> = {
  admin: "Painel",
  campaign: "Campanha",
  coupon: "Cupom",
};
const PLAN_SITUATION: Record<string, Presentation> = {
  on_sale: { label: "À venda", tone: "success" },
  inactive: { label: "Inativo", tone: "neutral" },
  archived: { label: "Arquivado", tone: "warning" },
};

export function planSituationPresentation(situation: string): Presentation {
  return PLAN_SITUATION[situation] ?? { label: situation, tone: "neutral" };
}
const COUPON_SITUATION: Record<string, Presentation> = {
  scheduled: { label: "Agendado", tone: "info" },
  active: { label: "Valendo", tone: "success" },
  paused: { label: "Pausado", tone: "neutral" },
  expired: { label: "Expirado", tone: "neutral" },
  exhausted: { label: "Esgotado", tone: "warning" },
};

export function couponSituationPresentation(situation: string): Presentation {
  return COUPON_SITUATION[situation] ?? { label: situation, tone: "neutral" };
}