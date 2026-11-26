/**
 * =========================================================================================
 * ARQUIVO: src/modules/onboarding/validators.ts
 * CAMADA:  Domain / Business Rules (Módulo Onboarding & Qualificação de Leads)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Centraliza as validações matemáticas de CPF e CNPJ (Módulo 11), sanitização de
 * documentos e catálogos oficiais de operadoras de saúde e faixas de funcionários
 * utilizados na qualificação de leads B2B do GenteSync.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação dos validadores de CPF/CNPJ e catálogos de onboarding.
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