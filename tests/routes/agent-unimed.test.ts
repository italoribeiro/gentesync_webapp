// @vitest-environment node
/**
 * Rotas da API do agente Unimed com banco (Supabase falso em memória) e TOTVS RM simulados.
 * A guarda de permissão e acesso, o parser, a paginação, o agrupamento e a consolidação rodam de
 * verdade; só as bordas (sessão, banco, RM) são simuladas. Nada sai da máquina.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { createFakeDb, type FakeDb } from "../helpers/fake-supabase";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";

const h = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  role: "owner",
  lookup: vi.fn(),
  historySend: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: async () => {}, cacheLife() {}, cacheTag() {}, revalidateTag() {} }));
vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeClient: make } = await import("../helpers/fake-supabase");
  return { createAdminClient: () => make(h.db) };
});
vi.mock("@/lib/supabase/server", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/supabase/server")>();
  const { createFakeClient: make } = await import("../helpers/fake-supabase");
  return {
    ...original,
    getActiveOrgContext: async () => ({ supabase: make(h.db), user: { id: "user-1" }, organizationId: ORG, role: h.role }),
  };
});
vi.mock("@/lib/rm/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rm/client")>()),
  loadOrganizationRmConfig: async () => ({
    hostUrl: "https://rm.teste.invalid",
    authUser: "teste",
    authPass: "teste",
    rotaConsultaSql: "/api/consulta/",
    codSentencaLookup: "IR_ASU_003",
    codColigadaLookup: 7,
    codSistemaLookup: "P",
    rotaFopAssistencia: "/fop/assistencia",
    rotaFopEnvelope: "/fop/envelope",
    evtSaudeTitular: h.db.tables.rm_connections?.[0]?.evt_saude_titular ?? null,
    evtSaudeDependente: h.db.tables.rm_connections?.[0]?.evt_saude_dependente ?? null,
    evtEnvelopeTitular: "7029",
    evtEnvelopeDependente: "7029",
  }),
}));
vi.mock("@/lib/rm/lookup", () => ({ consultarBeneficiarioRm: h.lookup }));
vi.mock("@/lib/rm/health-history", () => ({ enviarHistoricoSaudeRm: h.historySend }));

const uploadRoute = await import("@/app/api/agents/unimed/upload/route");
const stagingRoute = await import("@/app/api/agents/unimed/staging/route");
const auditRoute = await import("@/app/api/agents/unimed/audit-chunk/route");
const historyRoute = await import("@/app/api/agents/unimed/sync-history-chunk/route");

// ------------------------------------------------------------------------------ apoio

function fakeCpf(seed: number): string {
  const base = String(seed).padStart(9, "0").split("").map(Number);
  const digit = (digits: number[], weight: number) => {
    const rest = (digits.reduce((acc, d, i) => acc + d * (weight - i), 0) * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  const d1 = digit(base, 10);
  return [...base, d1, digit([...base, d1], 11)].join("");
}

/** Planilha fictícia no layout da Unimed: `people` pessoas, `perPerson` linhas cada. */
function sheet(contract: string, people: number, perPerson: number): File {
  const head = new Array(29).fill("");
  head[0] = "NUM_CONTRATO";
  const data: unknown[][] = [head];
  for (let p = 0; p < people; p++) {
    for (let i = 0; i < perPerson; i++) {
      const line = new Array(29).fill("");
      line[0] = contract;
      line[4] = `TITULAR ${p}`;
      line[6] = `TITULAR ${p}`;
      line[7] = String(5000 + p);
      line[9] = fakeCpf(10000 + p);
      line[20] = "CONSULTA";
      line[25] = "20261115";
      line[28] = 1.5;
      data.push(line);
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), "Plan1");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new File([new Uint8Array(buffer)], `fatura ${contract} 11.2026.xlsx`);
}

async function upload(file: File, competencia?: string, complemento = false) {
  const form = new FormData();
  form.append("file", file);
  if (competencia) form.append("competencia", competencia);
  if (complemento) form.append("confirmarComplemento", "true");
  const res = await uploadRoute.POST(new NextRequest("http://localhost/api/agents/unimed/upload", { method: "POST", body: form }));
  return { status: res.status, body: await res.json() };
}

async function post(route: { POST: (req: NextRequest) => Promise<Response> }, body: unknown) {
  const res = await route.POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
}

function seed() {
  h.db = createFakeDb({
    module_subscriptions: [{ organization_id: ORG, module_slug: "coparticipacao", status: "active", provider: "manual", plan_id: null }],
    billing_settings: [{ key: "grace_days_past_due", value: "5" }],
    rm_connections: [{ organization_id: ORG, evt_saude_titular: "7028", evt_saude_dependente: "7028", evt_envelope_titular: "7029", evt_envelope_dependente: "7029" }],
    agent_runs: [],
    unimed_staging: [],
    plan_usage_lives: [],
    billing_expected_charges: [],
  });
  let counter = 0;
  h.db.rpc.next_batch_number = () => ++counter;
}

const staging = () => h.db.tables.unimed_staging;

beforeEach(() => {
  seed();
  h.role = "owner";
  h.lookup.mockReset();
  h.historySend.mockReset();
});

// ------------------------------------------------------------------------------ testes

describe("upload (lotes)", () => {
  it("exige a competência", async () => {
    const res = await upload(sheet("C1", 2, 1));
    expect(res.status).toBe(422);
    expect(res.body.mensagem).toMatch(/competência/);
  });

  it("cria o lote numerado, com as linhas ligadas a ele e a competência", async () => {
    const res = await upload(sheet("C1", 3, 2), "2026-11");
    expect(res.status).toBe(200);
    expect(res.body.lote).toMatchObject({ numero: 1, label: "Contrato C1 · Lote 1 · Novembro/26" });
    expect(staging()).toHaveLength(6);
    expect(staging().every((r) => r.batch_id === res.body.lote.id && r.competence === "2026-11")).toBe(true);
    expect(h.db.tables.agent_runs[0]).toMatchObject({ batch_number: 1, contract_number: "C1", competence: "2026-11-01" });
  });

  it("mesmo contrato e competência: bloqueia; com confirmação vira complemento", async () => {
    await upload(sheet("C1", 1, 1), "2026-11");
    const dup = await upload(sheet("C1", 1, 1), "2026-11");
    expect(dup.status).toBe(409);
    expect(dup.body.podeConfirmarComplemento).toBe(true);
    expect(dup.body.mensagem).toMatch(/Lote 1/);
    const comp = await upload(sheet("C1", 1, 1), "2026-11", true);
    expect(comp.body.lote.numero).toBe(2);
    expect(h.db.tables.agent_runs.find((r) => r.batch_number === 2)?.metadata).toMatchObject({ complemento: true });
    const outro = await upload(sheet("C1", 1, 1), "2026-12");
    expect(outro.status).toBe(200);
    expect(outro.body.lote.numero).toBe(3);
  });

  it("visualizador não importa (403)", async () => {
    h.role = "viewer";
    const res = await upload(sheet("C1", 1, 1), "2026-11");
    expect(res.status).toBe(403);
    expect(staging()).toHaveLength(0);
  });
});

describe("staging (tela e Excluir Carga)", () => {
  it("lista os lotes e devolve TODAS as linhas do lote (mais de 1.000)", async () => {
    const up = await upload(sheet("C1", 30, 50), "2026-11");
    expect(staging()).toHaveLength(1500);
    const res = await stagingRoute.GET(new NextRequest(`http://localhost/x?lote=${up.body.lote.id}`));
    const body = await res.json();
    expect(body.lotes).toHaveLength(1);
    expect(body.registros).toHaveLength(1500);
    expect(new Set(body.registros.map((r: { id: number }) => r.id)).size).toBe(1500);
    expect(body.eventos).toMatchObject({ saudeTitular: "7028", envelopeTitular: "7029" });
  });

  it("exclui só o lote escolhido e só para quem pode (agent:panic)", async () => {
    const a = await upload(sheet("C1", 2, 1), "2026-11");
    await upload(sheet("C2", 2, 1), "2026-11");
    h.db.tables.unimed_staging.push({ id: 9_999, organization_id: OTHER_ORG, batch_id: a.body.lote.id, status_integracao: 1 });

    h.role = "operator";
    const negado = await stagingRoute.DELETE(new NextRequest(`http://localhost/x?lote=${a.body.lote.id}`, { method: "DELETE" }));
    expect(negado.status).toBe(403);

    h.role = "owner";
    const ok = await stagingRoute.DELETE(new NextRequest(`http://localhost/x?lote=${a.body.lote.id}`, { method: "DELETE" }));
    expect(ok.status).toBe(200);
    expect(staging().filter((r) => r.organization_id === ORG)).toHaveLength(2);
    expect(staging().some((r) => r.id === 9_999)).toBe(true); // outra empresa intacta
    expect(h.db.tables.agent_runs).toHaveLength(1);
  });
});

describe("auditoria no RM", () => {
  it("consulta o RM uma vez por pessoa e aplica a resposta a todas as linhas dela", async () => {
    const up = await upload(sheet("C1", 4, 25), "2026-11");
    h.lookup.mockImplementation(async (_cfg: unknown, chapa: string) =>
      chapa === "5003" ? [] : [{ CODCOLIGADA: 7, CHAPA: `0${chapa}`, NRODEPEND: 0, CODSITUACAO: chapa === "5002" ? "D" : "A" }]
    );
    const res = await post(auditRoute, { loteId: up.body.lote.id, chunkSize: 30 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "CONCLUIDO", processados: 100, pessoas: 4, validos: 50, alertas: 25, erros: 25 });
    expect(h.lookup).toHaveBeenCalledTimes(4);
    const byChapa = (c: string) => staging().filter((r) => r.funcional_titular === c);
    expect(byChapa("5000").every((r) => r.status_integracao === 2 && r.erp_matricula === "05000" && r.erp_evento === "7028")).toBe(true);
    expect(byChapa("5002").every((r) => r.status_integracao === 3)).toBe(true);
    expect(byChapa("5003").every((r) => r.status_integracao === 4)).toBe(true);
  });

  it("rodadas por pessoa: continua de onde parou até concluir", async () => {
    const up = await upload(sheet("C1", 5, 3), "2026-11");
    h.lookup.mockResolvedValue([{ CODCOLIGADA: 7, CHAPA: "1", NRODEPEND: 0, CODSITUACAO: "A" }]);
    const first = await post(auditRoute, { loteId: up.body.lote.id, chunkSize: 2 });
    expect(first.body).toMatchObject({ status: "EM_ANDAMENTO", pessoas: 2, processados: 6, restantes: 9 });
    await post(auditRoute, { loteId: up.body.lote.id, chunkSize: 2 });
    const last = await post(auditRoute, { loteId: up.body.lote.id, chunkSize: 2 });
    expect(last.body.status).toBe("CONCLUIDO");
    expect(h.lookup).toHaveBeenCalledTimes(5);
    expect(staging().every((r) => r.status_integracao === 2)).toBe(true);
  });

  it("falha de comunicação vira erro de auditoria (não trava o lote)", async () => {
    const up = await upload(sheet("C1", 1, 2), "2026-11");
    h.lookup.mockRejectedValue(new Error("timeout"));
    const res = await post(auditRoute, { loteId: up.body.lote.id });
    expect(res.body.erros).toBe(2);
    expect(staging().every((r) => r.status_integracao === 4 && String(r.motivo_erro).includes("timeout"))).toBe(true);
  });

  it("recusa sem os eventos de saúde cadastrados (422) e lote inexistente (404)", async () => {
    const up = await upload(sheet("C1", 1, 1), "2026-11");
    h.db.tables.rm_connections[0].evt_saude_titular = null;
    const semEvento = await post(auditRoute, { loteId: up.body.lote.id });
    expect(semEvento.status).toBe(422);
    expect(h.lookup).not.toHaveBeenCalled();
    const inexistente = await post(auditRoute, { loteId: "00000000-0000-4000-8000-000000000000" });
    expect(inexistente.status).toBe(404);
    expect(h.db.tables.agent_runs).toHaveLength(1); // a guarda não cria lote vazio
  });

  it("visualizador não audita (403)", async () => {
    const up = await upload(sheet("C1", 1, 1), "2026-11");
    h.role = "viewer";
    expect((await post(auditRoute, { loteId: up.body.lote.id })).status).toBe(403);
  });
});

describe("envio do histórico ao RM", () => {
  it("consolida a pessoa com TODAS as linhas, mesmo além de 1.000 (bug de 03/12/2026)", async () => {
    // 1 pessoa com 1.200 linhas de R$ 1,50: um único lançamento de R$ 1.800,00.
    const up = await upload(sheet("C1", 1, 1200), "2026-11");
    for (const r of staging()) Object.assign(r, { status_integracao: 2, erp_cod_empresa: "7", erp_matricula: "05000", erp_nro_depend: "0", erp_evento: "7028" });
    h.historySend.mockResolvedValue({ sucesso: true, duplicado: false, erroPeriodo: false, idRm: "1", mensagemErro: null });

    const res = await post(historyRoute, { loteId: up.body.lote.id, anoComp: 2026, mesComp: 11, nroPeriodo: 702, dtPagto: "2026-12-04T00:00:00-03:00", chunkSize: 10 });
    expect(res.status).toBe(200);
    expect(h.historySend).toHaveBeenCalledTimes(1);
    expect(h.historySend.mock.calls[0][1]).toMatchObject({ CODCOLIGADA: 7, CHAPA: "05000", CODEVENTO: "7028", VALOR: 1800 });
    expect(staging().every((r) => r.status_integracao === 5)).toBe(true);
  });

  it("disjuntor: período fechado no RM interrompe e marca o restante com erro", async () => {
    const up = await upload(sheet("C1", 3, 1), "2026-11");
    staging().forEach((r, i) => Object.assign(r, { status_integracao: 2, erp_cod_empresa: "7", erp_matricula: String(i), erp_nro_depend: "0", erp_evento: "7028" }));
    h.historySend.mockResolvedValue({ sucesso: false, duplicado: false, erroPeriodo: true, idRm: null, mensagemErro: "Folha fechada" });
    const res = await post(historyRoute, { loteId: up.body.lote.id, anoComp: 2026, mesComp: 11, nroPeriodo: 702, dtPagto: "2026-12-04T00:00:00-03:00", chunkSize: 10 });
    expect(res.body.disjuntorAcionado).toBe(true);
    expect(h.historySend).toHaveBeenCalledTimes(1);
    expect(staging().every((r) => r.status_integracao === 6)).toBe(true);
  });
});
