/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/asaas/customers.ts
 * CAMADA:  Core / Infrastructure (Clientes do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cada organização (empresa) do GenteSync é um cliente no Asaas, agrupado em "GenteSync"
 * (`groupName`, recurso nativo de agrupamento de clientes do Asaas). O cliente é identificado
 * pela referência externa `gentesync:org:<id>`. Como o Asaas permite clientes duplicados e a
 * conta pode ser compartilhada com outros produtos, a criação só ocorre depois de buscar por
 * essa referência (também protege contra reenvio após timeout).
 * Os telefones (comercial e WhatsApp) são enviados; a validade deles é responsabilidade do
 * cadastro da empresa (o Asaas recusa o cadastro do cliente com telefone inválido).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `client.ts`, `src/modules/billing/asaas-mapping.ts`
 * - Consumido por: `src/lib/billing/checkout.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação (busca por referência externa e criação com grupo).
 * - [28/11/2026] v1.0.1: Telefones voltam a ser enviados (decisão: validar no cadastro da empresa).
 * =========================================================================================
 */

import {
  ASAAS_CUSTOMER_GROUP,
  customerExternalReference,
  onlyDigits,
} from "@/modules/billing/asaas-mapping";
import { asaasRequest, type AsaasCallContext } from "./client";

/**
 * Dados da organização usados para cadastrar o cliente no Asaas.
 */
export interface OrganizationBillingProfile {
  id: string;
  name: string;
  cnpj: string | null;
  email_corporativo: string | null;
  admin_email: string | null;
  telefone_comercial: string | null;
  whatsapp: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
}

interface AsaasCustomer {
  id: string;
  deleted?: boolean;
}

interface AsaasList<T> {
  data: T[];
  totalCount?: number;
}

/**
 * Garante o cliente Asaas da organização e devolve o seu id.
 *
 * @param knownCustomerId Id já conhecido localmente (evita qualquer chamada)
 * @throws {Error} quando faltam dados obrigatórios (nome e CNPJ)
 */
export async function ensureAsaasCustomer(
  ctx: AsaasCallContext,
  org: OrganizationBillingProfile,
  knownCustomerId?: string | null
): Promise<{ customerId: string; created: boolean }> {
  if (knownCustomerId) {
    return { customerId: knownCustomerId, created: false };
  }

  const reference = customerExternalReference(org.id);

  const search = await asaasRequest<AsaasList<AsaasCustomer>>(ctx, {
    operation: "customer.search",
    method: "GET",
    path: `/customers?externalReference=${encodeURIComponent(reference)}&limit=1`,
  });

  const found = search.data.data?.find((customer) => !customer.deleted);
  if (found) {
    return { customerId: found.id, created: false };
  }

  const cpfCnpj = onlyDigits(org.cnpj);
  if (!org.name?.trim() || !cpfCnpj) {
    throw new Error("Cadastro da empresa incompleto: nome e CNPJ são obrigatórios para assinar.");
  }

  const created = await asaasRequest<AsaasCustomer>(ctx, {
    operation: "customer.create",
    method: "POST",
    path: "/customers",
    body: {
      name: org.name.trim(),
      cpfCnpj,
      email: org.email_corporativo?.trim() || org.admin_email?.trim() || undefined,
      phone: onlyDigits(org.telefone_comercial),
      mobilePhone: onlyDigits(org.whatsapp),
      postalCode: onlyDigits(org.cep),
      address: org.logradouro?.trim() || undefined,
      addressNumber: org.numero?.trim() || undefined,
      complement: org.complemento?.trim() || undefined,
      province: org.bairro?.trim() || undefined,
      externalReference: reference,
      groupName: ASAAS_CUSTOMER_GROUP,
    },
  });

  return { customerId: created.data.id, created: true };
}
