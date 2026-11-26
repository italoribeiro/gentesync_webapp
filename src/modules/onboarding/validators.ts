/**
 * =========================================================================================
 * ARQUIVO: src/modules/onboarding/validators.ts
 * CAMADA:  Domain / Business Rules (Módulo Onboarding & Qualificação de Leads)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Centraliza validações matemáticas (CPF/CNPJ Módulo 11), validações de tipo (CEP,
 * telefone brasileiro, URL de site e e-mail), máscaras de entrada para campos numéricos
 * e catálogos oficiais de operadoras de saúde e faixas de funcionários.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por:
 *     - `src/modules/onboarding/lookup.service.ts` (validação prévia de CNPJ/CEP)
 *     - `src/app/api/onboarding/register/route.ts` (validação estrita no servidor)
 *     - `src/app/onboarding/page.tsx` (máscaras em tempo real e validação no cliente)
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação dos validadores de CPF/CNPJ e catálogos de onboarding.
 * - [26/11/2026] v1.1.0: Adicionadas máscaras numéricas (CNPJ, CPF, CEP, Telefone) e
 *   validadores de tipo (CEP, Telefone, URL de site obrigatório e E-mail).
 * =========================================================================================
 */

export const HEALTH_OPERATORS = [
  "Unimed",
  "Hapvida",
  "Bradesco Saúde",
  "SulAmérica",
  "Amil",
  "NotreDame Intermédica",
  "Porto Seguro Saúde",
  "Cassi",
  "Geap",
  "Outra",
] as const;

export const EMPLOYEE_RANGES = [
  "Até 50 funcionários",
  "51 a 200 funcionários",
  "201 a 500 funcionários",
  "501 a 1.500 funcionários",
  "Acima de 1.500 funcionários",
] as const;

/**
 * Remove qualquer caractere não numérico de uma string.
 */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Aplica máscara de CNPJ (`00.000.000/0001-00`) bloqueando letras e excesso de dígitos.
 */
export function formatCnpj(value: string): string {
  const digits = onlyDigits(value).slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

/**
 * Aplica máscara de CPF (`000.000.000-00`) bloqueando letras e excesso de dígitos.
 */
export function formatCpf(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  return digits
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

/**
 * Aplica máscara de CEP (`00000-000`) bloqueando letras e excesso de dígitos.
 */
export function formatCep(value: string): string {
  const digits = onlyDigits(value).slice(0, 8);
  return digits.replace(/^(\d{5})(\d)/, "$1-$2");
}

/**
 * Aplica máscara de telefone/WhatsApp brasileiro (`(00) 0000-0000` ou `(00) 00000-0000`).
 */
export function formatPhone(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 10) {
    return digits
      .replace(/^(\d{2})(\d)/, "($1) $2")
      .replace(/(\d{4})(\d)/, "$1-$2");
  }
  return digits
    .replace(/^(\d{2})(\d)/, "($1) $2")
    .replace(/(\d{5})(\d)/, "$1-$2");
}

/**
 * Valida CPF brasileiro utilizando o algoritmo oficial de Módulo 11.
 */
export function isValidCpf(rawCpf: string): boolean {
  const cpf = onlyDigits(rawCpf);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(cpf[i]) * (10 - i);
  }
  let digit1 = (sum * 10) % 11;
  if (digit1 === 10) digit1 = 0;
  if (digit1 !== Number(cpf[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(cpf[i]) * (11 - i);
  }
  let digit2 = (sum * 10) % 11;
  if (digit2 === 10) digit2 = 0;

  return digit2 === Number(cpf[10]);
}

/**
 * Valida CNPJ brasileiro utilizando o algoritmo oficial de Módulo 11.
 */
export function isValidCnpj(rawCnpj: string): boolean {
  const cnpj = onlyDigits(rawCnpj);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  const calcDigit = (base: string, weights: number[]) => {
    const sum = weights.reduce((acc, w, idx) => acc + Number(base[idx]) * w, 0);
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  const d1 = calcDigit(cnpj, weights1);
  const d2 = calcDigit(cnpj, weights2);

  return d1 === Number(cnpj[12]) && d2 === Number(cnpj[13]);
}

/**
 * Valida se o CEP possui exatamente 8 dígitos numéricos.
 */
export function isValidCep(rawCep: string): boolean {
  return onlyDigits(rawCep).length === 8;
}

/**
 * Valida se o telefone/WhatsApp brasileiro possui 10 (fixo) ou 11 (celular) dígitos.
 */
export function isValidPhone(rawPhone: string): boolean {
  const len = onlyDigits(rawPhone).length;
  return len === 10 || len === 11;
}

/**
 * Valida formato básico de e-mail corporativo.
 */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Valida URL de site corporativo (aceita com ou sem `https://`, exigindo domínio válido).
 */
export function isValidWebsiteUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(normalized);
    return parsed.hostname.includes(".");
  } catch {
    return false;
  }
}