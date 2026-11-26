/**
 * =========================================================================================
 * ARQUIVO: src/modules/onboarding/lookup.service.ts
 * CAMADA:  Integration Service (BrasilAPI — CNPJ & CEP)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Consulta a BrasilAPI para auto-preenchimento de dados empresariais via CNPJ e endereço
 * via CEP. Caso o CNPJ não retorne CEP ou endereço completo, o formulário mantém os campos
 * abertos para preenchimento manual ou consulta secundária por CEP.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação dos serviços de consulta pública de CNPJ e CEP.
 * =========================================================================================
 */

import { isValidCnpj, onlyDigits } from "./validators";

export interface CnpjLookupResult {
  razaoSocial: string;
  nomeFantasia: string;
  cep: string;
  logradouro: string;
  numero: string;
  bairro: string;
  complemento: string;
  cidade: string;
  uf: string;
  telefone: string;
  email: string;
}

export interface CepLookupResult {
  cep: string;
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
}

/**
 * Busca dados cadastrais da empresa na BrasilAPI pelo CNPJ.
 */
export async function lookupCnpj(rawCnpj: string): Promise<CnpjLookupResult> {
  const cnpj = onlyDigits(rawCnpj);
  if (!isValidCnpj(cnpj)) {
    throw new Error("CNPJ inválido. Verifique os 14 dígitos informados.");
  }

  const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`);
  if (!res.ok) {
    throw new Error("CNPJ não encontrado na base da Receita Federal.");
  }

  const data = await res.json();
  return {
    razaoSocial: data.razao_social ?? "",
    nomeFantasia: data.nome_fantasia || data.razao_social || "",
    cep: onlyDigits(String(data.cep ?? "")),
    logradouro: data.logradouro ?? "",
    numero: data.numero ?? "",
    bairro: data.bairro ?? "",
    complemento: data.complemento ?? "",
    cidade: data.municipio ?? "",
    uf: data.uf ?? "",
    telefone: data.ddd_telefone_1 ?? "",
    email: data.email ?? "",
  };
}

/**
 * Busca endereço na BrasilAPI pelo CEP (8 dígitos).
 */
export async function lookupCep(rawCep: string): Promise<CepLookupResult> {
  const cep = onlyDigits(rawCep);
  if (cep.length !== 8) {
    throw new Error("CEP inválido. Informe 8 dígitos.");
  }

  const res = await fetch(`https://brasilapi.com.br/api/cep/v1/${cep}`);
  if (!res.ok) {
    throw new Error("CEP não encontrado.");
  }

  const data = await res.json();
  return {
    cep,
    logradouro: data.street ?? "",
    bairro: data.neighborhood ?? "",
    cidade: data.city ?? "",
    uf: data.state ?? "",
  };
}