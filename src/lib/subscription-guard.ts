/**
 * =========================================================================================
 * ARQUIVO: src/lib/subscription-guard.ts
 * CAMADA:  Core Security / Server-Side Subscription Guard
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Intercepta no servidor qualquer tentativa de acesso direto via URL a módulos pagos
 * (`/agents/*`, `/history/*`, `/settings/*`). Caso a assinatura da organização não esteja
 * `active`, bloqueia a renderização e redireciona imediatamente para `/billing`.
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do guarda server-side de assinatura ativa.
 * =========================================================================================
 */

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  evaluateEntitlements,
  OrganizationEntitlements,
} from "@/modules/billing/entitlements";

export async function requireActiveSubscription(): Promise<OrganizationEntitlements> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role, organizations(subscription_status)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!membership) {
    redirect("/onboarding");
  }

  const orgData = Array.isArray(membership.organizations)
    ? membership.organizations[0]
    : membership.organizations;

  const entitlements = evaluateEntitlements(
    orgData?.subscription_status,
    membership.role
  );

  if (!entitlements.isSubscriptionActive) {
    redirect("/billing");
  }

  return entitlements;
}