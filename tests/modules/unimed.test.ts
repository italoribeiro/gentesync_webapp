// @vitest-environment node
/**
 * Regras puras do agente Unimed: parser da planilha, limite de vidas, lotes e competência,
 * eventos da folha, auditoria por pessoa, consolidação/prévias, conciliação, filtros e paginação.
 * Planilhas geradas aqui com dados FICTÍCIOS (nenhum dado real de beneficiário).
 */
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { normalizeCpf, parseUnimedExcel } from "@/modules/unimed/parser";
import { allocateLives, cycleKeyFor, lifeKey } from "@/modules/unimed/plan-limit";
import { deriveRunStatus } from "@/modules/unimed/run-status";
import {
  batchLabel,
  competenceParts,
  formatCompetence,
  isCompetenceInput,
  suggestCompetence,
} from "@/modules/unimed/batch";
import { folhaEventsOf, missingFolhaEvents, missingFolhaEventsMessage } from "@/modules/unimed/folha-events";
import { groupAuditLookups, lookupName } from "@/modules/unimed/audit-groups";
import { FLOW_STATUSES, reconcileBatch } from "@/modules/unimed/reconciliation";
import {
  EMPTY_ANALYTIC_FILTERS,
  filterAnalyticRows,
  filterPreviewRows,
  normalizeSearch,
  paginate,
  sumValues,
} from "@/modules/unimed/table-filters";
import { mapWithConcurrency } from "@/lib/async-pool";
import {
  buildSyntheticPreview,
  consolidateForPreview,
  type FolhaContextParams,
  type UnimedStagingRow,
} from "@/services/unimed-agent.service";

/** CPF fictício válido (dígitos verificadores calculados) a partir de uma semente. */
function fakeCpf(seed: number): string {
  const base = String(seed).padStart(9, "0").split("").map(Number);
  const digit = (digits: number[], weight: number) => {
    const sum = digits.reduce((acc, d, i) => acc + d * (weight - i), 0);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  const d1 = digit(base, 10);
  const d2 = digit([...base, d1], 11);
  return [...base, d1, d2].join("");
}

/** Planilha no layout da Unimed (29 colunas; só as usadas pelo parser são preenchidas). */
function unimedSheet(rows: { cpf: string | number; titular: string; usou: string; chapa: string; valor: number; data?: string }[]) {
  const head = new Array(29).fill("");
  head[0] = "NUM_CONTRATO";
  const data: unknown[][] = [head];
  for (const r of rows) {
    const line = new Array(29).fill("");
    line[0] = "CONTRATO-TESTE";
    line[4] = r.titular;
    line[6] = r.usou;
    line[7] = r.chapa;
    line[9] = r.cpf;
    line[20] = "CONSULTA TESTE";
    line[25] = r.data ?? "20261115";
    line[28] = r.valor;
    data.push(line);
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), "Plan1");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
}

describe("parser da planilha", () => {
  it("lê linhas válidas e soma o valor", () => {
    const report = parseUnimedExcel(
      unimedSheet([
        { cpf: fakeCpf(1), titular: "TITULAR UM", usou: "TITULAR UM", chapa: "00001", valor: 10.5 },
        { cpf: fakeCpf(1), titular: "TITULAR UM", usou: "DEPENDENTE UM", chapa: "00001", valor: 4.25 },
      ])
    );
    expect(report.numContratoDetectado).toBe("CONTRATO-TESTE");
    expect(report.linhasValidas).toBe(2);
    expect(report.linhasRejeitadas).toBe(0);
    expect(report.valorTotalValido).toBeCloseTo(14.75, 2);
  });

  it("rejeita CPF inválido, data inválida e valor negativo", () => {
    const report = parseUnimedExcel(
      unimedSheet([
        { cpf: "12345678900", titular: "A", usou: "A", chapa: "1", valor: 1 },
        { cpf: fakeCpf(2), titular: "B", usou: "B", chapa: "2", valor: 1, data: "2026-11" },
        { cpf: fakeCpf(3), titular: "C", usou: "C", chapa: "3", valor: -1 },
        { cpf: fakeCpf(4), titular: "D", usou: "D", chapa: "4", valor: 1 },
      ])
    );
    expect(report.linhasValidas).toBe(1);
    expect(report.linhasRejeitadas).toBe(3);
  });

  it("CPF sem zero à esquerda (coluna numérica) é completado (bug do CSV de 03/12/2026)", () => {
    const umZero = fakeCpf(12345678); // "0123456789.." vira número com 10 dígitos
    const doisZeros = fakeCpf(1234567); // "0012345678.." vira número com 9 dígitos
    expect(umZero.startsWith("0") && !umZero.startsWith("00")).toBe(true);
    expect(doisZeros.startsWith("00") && !doisZeros.startsWith("000")).toBe(true);
    const report = parseUnimedExcel(
      unimedSheet([
        { cpf: Number(umZero), titular: "E", usou: "E", chapa: "5", valor: 2 },
        { cpf: Number(doisZeros), titular: "F", usou: "F", chapa: "6", valor: 3 },
      ])
    );
    expect(report.linhasValidas).toBe(2);
    expect(normalizeCpf(umZero.slice(1))).toBe(umZero);
    expect(normalizeCpf(doisZeros.slice(2))).toBe(doisZeros);
  });

  it("não completa números curtos demais (continuam inválidos)", () => {
    expect(normalizeCpf("191")).toBe("191");
    const report = parseUnimedExcel(unimedSheet([{ cpf: Number(fakeCpf(1)), titular: "G", usou: "G", chapa: "7", valor: 1 }]));
    expect(report.linhasValidas).toBe(0);
  });
  it("recusa planilha sem a coluna NUM_CONTRATO", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["OUTRA"], ["x"]]), "Plan1");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    expect(() => parseUnimedExcel(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer)).toThrow(/NUM_CONTRATO/);
  });
});

describe("limite de vidas", () => {
  const row = (cpf: string, usou: string) => ({ cpf_titular: cpf, nome_usou: usou, nome_titular: "TITULAR" });

  it("vida = CPF do titular + pessoa (sem acento e maiúsculas)", () => {
    expect(lifeKey(row("123.456", "José da Silva"))).toBe(lifeKey(row("123456", "JOSE  DA SILVA")));
  });

  it("admite na ordem da planilha até o limite; vida repetida não conta de novo", () => {
    const rows = [row("1", "A"), row("1", "B"), row("1", "A"), row("2", "C")];
    const alloc = allocateLives(rows, new Set(), 2);
    expect(alloc.admittedIndexes).toEqual([0, 1, 2]);
    expect(alloc.outOfPlanIndexes).toEqual([3]);
    expect(alloc.usedAfter).toBe(2);
  });

  it("sem limite admite tudo; vidas já contadas no ciclo são reaproveitadas", () => {
    expect(allocateLives([row("1", "A"), row("2", "B")], new Set(), null).outOfPlanIndexes).toEqual([]);
    const counted = new Set([lifeKey(row("1", "A"))]);
    const alloc = allocateLives([row("1", "A"), row("2", "B")], counted, 1);
    expect(alloc.reusedLives).toHaveLength(1);
    expect(alloc.outOfPlanIndexes).toEqual([1]);
  });

  it("ciclo: carga grátis, período pago ou mês", () => {
    expect(cycleKeyFor(true, null, new Date())).toBe("FREE");
    expect(cycleKeyFor(false, "2027-01-02T02:59:59+00:00", new Date())).toBe("P:2027-01-02");
    expect(cycleKeyFor(false, null, new Date("2026-12-03T12:00:00Z"))).toBe("M:2026-12");
  });
});

describe("status do lote", () => {
  it("deriva da contagem por status", () => {
    expect(deriveRunStatus({ 1: 10 })).toBe("uploaded");
    expect(deriveRunStatus({ 2: 5, 3: 1 })).toBe("audited");
    expect(deriveRunStatus({ 5: 3 })).toBe("history_synced");
    expect(deriveRunStatus({ 7: 3, 3: 1 })).toBe("completed");
    expect(deriveRunStatus({ 7: 1, 8: 1 })).toBe("error");
    expect(deriveRunStatus({ 4: 2 })).toBe("error");
  });
});

describe("lotes e competência", () => {
  it("sugere a competência pelo nome do arquivo", () => {
    expect(suggestCompetence("SEBRAE CE 11.2026.CSV", "2026-12-03")).toBe("2026-11");
    expect(suggestCompetence("fatura_2026-10.xlsx", "2026-12-03")).toBe("2026-10");
    expect(suggestCompetence("unimed 03-2027.xls", "2026-12-03")).toBe("2027-03");
    expect(suggestCompetence("planilha.xlsx", "2026-12-03")).toBe("2026-12");
    expect(suggestCompetence("contrato 51994042060.csv", "2026-12-03")).toBe("2026-12");
  });

  it("valida, formata e separa a competência", () => {
    expect(isCompetenceInput("2026-11")).toBe(true);
    expect(isCompetenceInput("2026-13")).toBe(false);
    expect(formatCompetence("2026-11-01")).toBe("Novembro/26");
    expect(formatCompetence(null)).toBe("competência não informada");
    expect(competenceParts("2026-03-01")).toEqual({ year: 2026, month: 3 });
  });

  it("rótulo do lote", () => {
    expect(batchLabel({ contractNumber: "9999999", batchNumber: 1, competence: "2026-11-01" })).toBe(
      "Contrato 9999999 · Lote 1 · Novembro/26"
    );
  });
});

describe("eventos da folha", () => {
  const events = folhaEventsOf({ evtSaudeTitular: " 7028 ", evtSaudeDependente: "7028", evtEnvelopeTitular: "", evtEnvelopeDependente: null });

  it("limpa os códigos e aponta o que falta por etapa", () => {
    expect(events.saudeTitular).toBe("7028");
    expect(missingFolhaEvents(events, "saude")).toEqual([]);
    expect(missingFolhaEvents(events, "envelope")).toEqual(["Envelope Folha (Titular)", "Envelope Folha (Dependente)"]);
    expect(missingFolhaEventsMessage(["X"])).toBe("Cadastre em Conexão RM > Eventos da Folha: X.");
  });
});

describe("auditoria por pessoa", () => {
  const r = (id: number, chapa: string | null, usou: string | null, titular = "TITULAR") => ({
    id,
    funcional_titular: chapa,
    nome_usou: usou,
    nome_titular: titular,
  });

  it("uma consulta por chapa + nome, na ordem da planilha; sem chapa não consulta", () => {
    const groups = groupAuditLookups([r(1, "10", "ANA"), r(2, "10", "ANA"), r(3, "10", "BIA"), r(4, null, "X"), r(5, " 10 ", "ANA"), r(6, null, "Y")]);
    expect(groups.map((g) => [g.chapa, g.nome, g.ids])).toEqual([
      ["10", "ANA", [1, 2, 5]],
      ["10", "BIA", [3]],
      ["", "X", [4, 6]],
    ]);
  });

  it("nome da busca: quem usou; senão o titular", () => {
    expect(lookupName({ nome_usou: "  ", nome_titular: "TIT" })).toBe("TIT");
    expect(lookupName({ nome_usou: "USOU", nome_titular: "TIT" })).toBe("USOU");
  });

  it("concorrência limitada mantém a ordem dos resultados", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(peak).toBeLessThanOrEqual(3);
  });
});

const eventos = { saudeTitular: "7028", saudeDependente: "7030", envelopeTitular: "7029", envelopeDependente: "7031" };
const folha: FolhaContextParams = { anoComp: 2026, mesComp: 11, nroPeriodo: 702, dtPagto: "2026-12-04", reprocessarErros: false };
const stagingRow = (over: Partial<UnimedStagingRow>): UnimedStagingRow => ({
  id: 1,
  num_contrato: "C",
  cpf_titular: "00000000000",
  funcional_titular: "1",
  nome_titular: "TITULAR",
  nome_usou: "TITULAR",
  data_pagto_sinistro: null,
  procedimento_descricao: null,
  coparticipacao_valor: 10,
  erp_cod_empresa: "7",
  erp_matricula: "123",
  erp_nro_depend: "0",
  erp_situac_fun: "A",
  erp_evento: null,
  status_integracao: 2,
  recibo_rm: null,
  motivo_erro: null,
  ...over,
});

describe("consolidação (prévias e envio)", () => {
  it("histórico agrupa por pessoa e evento; envelope soma titular e dependentes na chapa", () => {
    const rows = [
      stagingRow({ id: 1, erp_nro_depend: "0", coparticipacao_valor: 10 }),
      stagingRow({ id: 2, erp_nro_depend: "0", coparticipacao_valor: 5 }),
      stagingRow({ id: 3, erp_nro_depend: "1", coparticipacao_valor: 2.5 }),
    ];
    const hist = consolidateForPreview(rows, "history", eventos);
    expect(hist.map((g) => [g.dependente, g.evento, g.valorTotal, g.qtdLinhas])).toEqual([
      ["0", "7028", 15, 2],
      ["1", "7030", 2.5, 1],
    ]);
    const env = consolidateForPreview(rows, "envelope", eventos);
    expect(env.map((g) => [g.evento, g.valorTotal])).toEqual([
      ["7029", 15],
      ["7031", 2.5],
    ]);
  });

  it("prévia mostra só o que falta enviar na etapa; o evento da auditoria tem prioridade no histórico", () => {
    const rows = [stagingRow({ id: 1, status_integracao: 2, erp_evento: "7777" }), stagingRow({ id: 2, status_integracao: 5 })];
    expect(buildSyntheticPreview(rows, "history", folha, eventos).map((g) => g.evento)).toEqual(["7777"]);
    expect(buildSyntheticPreview(rows, "envelope", folha, eventos).map((g) => g.evento)).toEqual(["7029"]);
  });
});

describe("conciliação do lote", () => {
  const recon = (rows: UnimedStagingRow[]) => {
    const flow = rows.filter((row) => FLOW_STATUSES.includes(row.status_integracao));
    return reconcileBatch(rows, consolidateForPreview(flow, "history", eventos), consolidateForPreview(flow, "envelope", eventos));
  };

  it("conciliado, explicado e aguardando auditoria", () => {
    expect(recon([stagingRow({ status_integracao: 2 }), stagingRow({ id: 2, status_integracao: 7, erp_matricula: "9" })]).state).toBe("reconciled");
    const explained = recon([stagingRow({ status_integracao: 2 }), stagingRow({ id: 2, status_integracao: 3, coparticipacao_valor: 4 })]);
    expect(explained.state).toBe("explained");
    expect(explained.differenceCents).toBe(400);
    expect(explained.exclusions).toEqual([{ label: "Demitidos", count: 1, cents: 400 }]);
    expect(recon([stagingRow({ status_integracao: 1 })]).state).toBe("awaiting");
  });

  it("soma em centavos sem erro de ponto flutuante", () => {
    const r = recon(Array.from({ length: 1000 }, (_, i) => stagingRow({ id: i, coparticipacao_valor: 0.1 })));
    expect(r.base.cents).toBe(10000);
    expect(r.state).toBe("reconciled");
  });
});

describe("filtros e paginação das tabelas", () => {
  const rows = Array.from({ length: 237 }, (_, i) =>
    stagingRow({
      id: i,
      nome_usou: i === 5 ? "José Ávila" : `PESSOA ${i}`,
      cpf_titular: i === 7 ? "12345678909" : "00000000000",
      status_integracao: [1, 2, 4, 5][i % 4],
      erp_situac_fun: ["A", "F", "D", null, "P"][i % 5],
    })
  );

  it("páginas cobrem todas as linhas sem repetir; página fora do intervalo cai na última", () => {
    const ids = new Set<number>();
    const pages = paginate(rows, 1, 50).totalPages;
    for (let p = 1; p <= pages; p++) for (const row of paginate(rows, p, 50).items) ids.add(row.id);
    expect(ids.size).toBe(237);
    expect(paginate(rows, 99, 50)).toMatchObject({ page: 5, from: 201, to: 237 });
    expect(paginate([], 3, 50)).toMatchObject({ from: 0, totalPages: 1 });
  });

  it("busca sem acento, por CPF com pontuação, status e situação", () => {
    expect(filterAnalyticRows(rows, { ...EMPTY_ANALYTIC_FILTERS, search: "jose avila" }).map((r) => r.id)).toEqual([5]);
    expect(filterAnalyticRows(rows, { ...EMPTY_ANALYTIC_FILTERS, search: "123.456.789-09" }).map((r) => r.id)).toEqual([7]);
    expect(filterAnalyticRows(rows, { ...EMPTY_ANALYTIC_FILTERS, status: "errors" }).every((r) => r.status_integracao === 4)).toBe(true);
    expect(filterAnalyticRows(rows, { ...EMPTY_ANALYTIC_FILTERS, situacao: "afastado" }).every((r) => r.erp_situac_fun === "P")).toBe(true);
    expect(normalizeSearch("  ÁRVORE ")).toBe("arvore");
    expect(sumValues([0.1, 0.2])).toBe(0.3);
  });

  it("prévias: busca por chapa e filtro de evento", () => {
    const preview = [
      { chave: "a", coligada: "7", chapa: "100", evento: "7028", valorTotal: 1, qtdLinhas: 1 },
      { chave: "b", coligada: "7", chapa: "200", evento: "7030", valorTotal: 2, qtdLinhas: 1 },
    ];
    expect(filterPreviewRows(preview, { search: "200", evento: "all" }).map((r) => r.chave)).toEqual(["b"]);
    expect(filterPreviewRows(preview, { search: "", evento: "7028" }).map((r) => r.chave)).toEqual(["a"]);
  });
});
