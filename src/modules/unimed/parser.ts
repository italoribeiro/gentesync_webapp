/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/parser.ts
 * CAMADA:  Domain / Business Logic (Excel Parser & Data Quality)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Motor de ingestão e saneamento (Data Cleansing) exclusivo para o layout homologado de
 * faturamento da operadora Unimed.
 *
 * LAYOUT DE COLUNAS HOMOLOGADO (Índices base-0):
 * - 0:  NUM_CONTRATO
 * - 4:  NOME_TITULAR
 * - 6:  NOME_USOU
 * - 7:  FUNCIONAL_TITULAR (Chapa)
 * - 9:  CPF_TITULAR
 * - 20: PROCEDIMENTO_DESCRICAO
 * - 25: DATA_PAGTO_SINISTRO (8 dígitos)
 * - 28: CO_PARTICIPACAO_VALOR
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do UnimedParserService.java (v1.1.0) para TypeScript
 *   utilizando SheetJS (xlsx) com validação de CPF (algoritmo módulo 11), data e valor.
 * - [03/12/2026] v1.1.0: CPF sem os zeros à esquerda (9 ou 10 dígitos, coluna numérica no arquivo) é
 *   completado antes da validação (`normalizeCpf`); antes a linha era rejeitada como CPF inválido.
 * =========================================================================================
 */

import * as XLSX from "xlsx";

/**
 * Representa uma linha saneada pronta para persistência na tabela `unimed_staging`.
 */
export interface UnimedParsedRow {
  num_contrato: string;
  cpf_titular: string;
  funcional_titular: string;
  nome_titular: string;
  nome_usou: string;
  data_pagto_sinistro: string;
  procedimento_descricao: string;
  coparticipacao_valor: number;
}

/**
 * Relatório consolidado da carga Excel (equivalente ao UploadReportDTO.java).
 */
export interface UnimedUploadReport {
  numContratoDetectado: string;
  totalLinhasLidas: number;
  linhasValidas: number;
  linhasRejeitadas: number;
  valorTotalValido: number;
  rejeicoes: string[];
  registros: UnimedParsedRow[];
}

/**
 * Remove espaços nas extremidades e aspas duplas residuais.
 *
 * @param val Valor bruto extraído da célula Excel
 * @returns String higienizada
 */
/**
 * CPF lido como número perde os zeros à esquerda (ex.: CSV/planilha exportado com a coluna numérica:
 * "01234567890" vira "1234567890"). Com 9 ou 10 dígitos, recoloca os zeros; a validação do dígito
 * verificador vem depois e continua rejeitando números errados.
 */
export function normalizeCpf(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length === 9 || digits.length === 10 ? digits.padStart(11, "0") : raw;
}

function cleanString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim().replace(/"/g, "");
}

/**
 * Converte o valor financeiro da célula Excel para número decimal seguro (2 casas).
 * Trata traços ("-"), prefixos "R$" e separadores brasileiros (1.234,56).
 *
 * @param raw Valor bruto da célula
 * @returns Número decimal arredondado para 2 casas (ou 0 se inválido/vazio)
 */
function parseDecimalValue(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;

  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : 0;
  }

  let str = String(raw).trim();
  if (!str || str === "-") return 0;

  str = str.replace(/R\$/gi, "").replace(/\s+/g, "");

  if (str.includes(",") && str.includes(".")) {
    str = str.replace(/\./g, "").replace(",", ".");
  } else if (str.includes(",")) {
    str = str.replace(",", ".");
  }

  const parsed = Number(str);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100) / 100;
}

/**
 * Valida CPF brasileiro utilizando dígitos verificadores (Módulo 11).
 * Aceita CPF com ou sem pontuação.
 *
 * @param cpfRaw CPF extraído da planilha
 * @returns true se o CPF for matematicamente válido
 */
export function isCpfValido(cpfRaw: string): boolean {
  const digits = cpfRaw.replace(/\D/g, "");
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  if (remainder !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  return remainder === Number(digits[10]);
}

/**
 * Valida a data de sinistro no padrão exigido pela Unimed (8 dígitos numéricos, ex: YYYYMMDD ou DDMMYYYY).
 *
 * @param dataRaw Data extraída da célula 25
 * @returns true se possuir exatamente 8 dígitos numéricos
 */
export function isDataUnimedValida(dataRaw: string): boolean {
  const digits = dataRaw.replace(/\D/g, "");
  return digits.length === 8;
}

/**
 * Motor principal de leitura e saneamento da planilha Excel da Unimed.
 *
 * @param fileBuffer Buffer binário do arquivo .xlsx ou .xls enviado pelo usuário
 * @throws {Error} Caso o cabeçalho 'NUM_CONTRATO' não seja localizado na primeira aba
 * @returns Relatório consolidado contendo registros válidos e logs de rejeição
 */
export function parseUnimedExcel(fileBuffer: ArrayBuffer | Buffer): UnimedUploadReport {
  const workbook = XLSX.read(fileBuffer, { type: "buffer", raw: true });
  const firstSheetName = workbook.SheetNames[0];

  if (!firstSheetName) {
    throw new Error("Arquivo Excel inválido: nenhuma aba encontrada.");
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    blankrows: false,
  });

  // 1. Busca dinâmica da linha de cabeçalho contendo NUM_CONTRATO na coluna 0
  let headerRowIndex = -1;
  for (let i = 0; i < rows.length; i++) {
    const firstCell = cleanString(rows[i]?.[0]).toUpperCase();
    if (firstCell.includes("NUM_CONTRATO")) {
      headerRowIndex = i;
      break;
    }
  }

  if (headerRowIndex === -1) {
    throw new Error(
      "Layout Inválido: Não foi possível localizar a linha de cabeçalho contendo a coluna 'NUM_CONTRATO'."
    );
  }

  const registros: UnimedParsedRow[] = [];
  const rejeicoes: string[] = [];
  let totalCentavos = 0;
  let totalLinhasLidas = 0;
  let numContratoDetectado = "";

  // 2. Varredura e Qualificação Sanitária linha a linha
  for (let i = headerRowIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;

    const numContrato = cleanString(row[0]);
    if (!numContrato) break; // Fim da tabela de dados

    totalLinhasLidas++;
    if (!numContratoDetectado) {
      numContratoDetectado = numContrato;
    }

    const linhaExcel = i + 1;
    const cpfTitular = normalizeCpf(cleanString(row[9]));
    const dataSinistro = cleanString(row[25]);
    const valorCopart = parseDecimalValue(row[28]);

    // Validação 1: CPF
    if (!isCpfValido(cpfTitular)) {
      rejeicoes.push(
        `Linha ${linhaExcel} ignorada: CPF '${cpfTitular}' é inválido.`
      );
      continue;
    }

    // Validação 2: Data Unimed (8 dígitos)
    if (!isDataUnimedValida(dataSinistro)) {
      rejeicoes.push(
        `Linha ${linhaExcel} ignorada: Data '${dataSinistro}' inválida (esperado 8 dígitos).`
      );
      continue;
    }

    // Validação 3: Valor não pode ser negativo
    if (valorCopart < 0) {
      rejeicoes.push(
        `Linha ${linhaExcel} ignorada: Valor negativo (${valorCopart}).`
      );
      continue;
    }

    totalCentavos += Math.round(valorCopart * 100);

    registros.push({
      num_contrato: numContrato,
      cpf_titular: cpfTitular,
      funcional_titular: cleanString(row[7]),
      nome_titular: cleanString(row[4]),
      nome_usou: cleanString(row[6]),
      data_pagto_sinistro: dataSinistro,
      procedimento_descricao: cleanString(row[20]),
      coparticipacao_valor: valorCopart,
    });
  }

  return {
    numContratoDetectado,
    totalLinhasLidas,
    linhasValidas: registros.length,
    linhasRejeitadas: rejeicoes.length,
    valorTotalValido: totalCentavos / 100,
    rejeicoes,
    registros,
  };
}