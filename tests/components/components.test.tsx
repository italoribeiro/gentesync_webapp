/**
 * Componentes de tela, testados como o usuário usa (clicar, digitar, ler): diálogo de
 * confirmação, botão de pânico, upload com competência, painel de conciliação, tabelas com
 * filtros e paginação e o card "Seu plano".
 */
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { ConfirmDialogProvider, useConfirm } from "@/components/confirm-dialog";
import { TablePagination } from "@/components/table-pagination";
import { PanicButton } from "@/app/(dashboard)/agents/unimed-copart/components/PanicButton";
import { UploadDropzone } from "@/app/(dashboard)/agents/unimed-copart/components/UploadDropzone";
import { ReconciliationPanel } from "@/app/(dashboard)/agents/unimed-copart/components/ReconciliationPanel";
import { AnalyticTable } from "@/app/(dashboard)/agents/unimed-copart/components/AnalyticTable";
import { PreviewTable } from "@/app/(dashboard)/agents/unimed-copart/components/PreviewTable";
import { CurrentPlanCard } from "@/app/(dashboard)/billing/components/CurrentPlanCard";
import type { UnimedStagingRow } from "@/services/unimed-agent.service";

/** Texto da tela sem o espaço especial que a formatação de moeda usa ("R$ 1,00"). */
const text = (el: HTMLElement) => (el.textContent ?? "").replace(/\u00a0/g, " ");

function ConfirmHarness({ onAnswer, tone }: { onAnswer: (value: boolean) => void; tone?: "danger" | "warning" | "info" }) {
  const confirm = useConfirm();
  return (
    <button type="button" onClick={async () => onAnswer(await confirm({ title: "Excluir a carga?", message: "Lote 1", tone }))}>
      perguntar
    </button>
  );
}

describe("diálogo de confirmação", () => {
  it("abre com título e mensagem; Sim responde true e fecha", async () => {
    const onAnswer = vi.fn();
    render(
      <ConfirmDialogProvider>
        <ConfirmHarness onAnswer={onAnswer} tone="danger" />
      </ConfirmDialogProvider>
    );
    fireEvent.click(screen.getByText("perguntar"));
    const dialog = await screen.findByRole("alertdialog", { name: "Excluir a carga?" });
    expect(within(dialog).getByText("Lote 1")).toBeTruthy();
    // ação destrutiva começa com o foco no "Não"
    expect(document.activeElement?.textContent).toBe("Não");
    await act(async () => fireEvent.click(within(dialog).getByText("Sim")));
    expect(onAnswer).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Não, Esc e clique fora respondem false", async () => {
    const onAnswer = vi.fn();
    render(
      <ConfirmDialogProvider>
        <ConfirmHarness onAnswer={onAnswer} />
      </ConfirmDialogProvider>
    );
    fireEvent.click(screen.getByText("perguntar"));
    await act(async () => fireEvent.click(within(await screen.findByRole("alertdialog")).getByText("Não")));
    fireEvent.click(screen.getByText("perguntar"));
    await screen.findByRole("alertdialog");
    await act(async () => fireEvent.keyDown(window, { key: "Escape" }));
    fireEvent.click(screen.getByText("perguntar"));
    await screen.findByRole("alertdialog");
    await act(async () => fireEvent.click(screen.getByLabelText("Não")));
    expect(onAnswer.mock.calls).toEqual([[false], [false], [false]]);
  });
});

describe("botão de pânico (Excluir Carga / Reverter Envelope)", () => {
  const setup = () => {
    const onDelete = vi.fn();
    const onRevert = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PanicButton visible disabled={false} hasEnvelopeRecords batchLabel="Contrato 9 · Lote 2 · Novembro/26" onRevertEnvelope={onRevert} onDeleteContract={onDelete} />
      </ConfirmDialogProvider>
    );
    return { onDelete, onRevert };
  };

  it("só exclui depois do Sim, citando o lote", async () => {
    const { onDelete } = setup();
    fireEvent.click(screen.getByText("Excluir Carga"));
    const dialog = await screen.findByRole("alertdialog", { name: "Excluir a carga?" });
    expect(text(dialog)).toContain("Contrato 9 · Lote 2 · Novembro/26");
    await act(async () => fireEvent.click(within(dialog).getByText("Não")));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Excluir Carga"));
    await act(async () => fireEvent.click(within(await screen.findByRole("alertdialog")).getByText("Sim")));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("reverter o envelope pede confirmação", async () => {
    const { onRevert } = setup();
    fireEvent.click(screen.getByText("Reverter Envelope RM"));
    await act(async () => fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Reverter o envelope no RM?" })).getByText("Sim")));
    expect(onRevert).toHaveBeenCalledOnce();
  });

  it("invisível sem a permissão", () => {
    render(
      <ConfirmDialogProvider>
        <PanicButton visible={false} disabled={false} hasEnvelopeRecords batchLabel={null} onRevertEnvelope={vi.fn()} onDeleteContract={vi.fn()} />
      </ConfirmDialogProvider>
    );
    expect(screen.queryByText("Excluir Carga")).toBeNull();
  });
});

describe("upload com competência", () => {
  it("sugere o mês pelo nome do arquivo e envia arquivo + competência", () => {
    const onSubmit = vi.fn();
    const { container } = render(<UploadDropzone uploading={false} onSubmit={onSubmit} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toBe(".xlsx,.xls,.csv");
    const file = new File(["x"], "SEBRAE CE 11.2026.CSV", { type: "text/csv" });
    fireEvent.change(input, { target: { files: [file] } });
    const month = container.querySelector('input[type="month"]') as HTMLInputElement;
    expect(month.value).toBe("2026-11");
    expect(text(container)).toContain("Novembro/26");
    fireEvent.click(screen.getByText("Importar como novo lote"));
    expect(onSubmit).toHaveBeenCalledWith(file, "2026-11");
  });

  it("sem competência válida não deixa importar", () => {
    const { container } = render(<UploadDropzone uploading={false} onSubmit={vi.fn()} />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(["x"], "a.xlsx")] } });
    fireEvent.change(container.querySelector('input[type="month"]') as HTMLInputElement, { target: { value: "" } });
    expect((screen.getByText("Importar como novo lote").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });
});

const row = (over: Partial<UnimedStagingRow>): UnimedStagingRow => ({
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
const eventos = { saudeTitular: "7028", saudeDependente: "7028", envelopeTitular: "7029", envelopeDependente: "7029" };

describe("painel de conciliação", () => {
  it("recém-importado só orienta (sem 'diferença')", () => {
    const { container } = render(<ReconciliationPanel rows={[row({ status_integracao: 1 }), row({ id: 2, status_integracao: 1 })]} eventos={eventos} />);
    const t = text(container);
    expect(t).toContain("R$ 20,00");
    expect(t).toContain("Aguardando auditoria");
    expect(t).toContain('Rode "1. Auditar no RM"');
    expect(t).not.toContain("Diferença");
  });

  it("após a auditoria mostra a diferença explicada", () => {
    const { container } = render(
      <ReconciliationPanel rows={[row({ status_integracao: 2 }), row({ id: 2, status_integracao: 3, coparticipacao_valor: 4 })]} eventos={eventos} />
    );
    const t = text(container);
    expect(t).toContain("Diferença explicada");
    expect(t).toContain("Demitidos: R$ 4,00 (1)");
  });
});

describe("tabelas com filtros e paginação", () => {
  const rows = Array.from({ length: 120 }, (_, i) => row({ id: i, nome_usou: i === 77 ? "Maria Sousa" : `PESSOA ${i}` }));

  it("mostra 50 por página, navega e filtra pela busca", () => {
    const { container } = render(<AnalyticTable rows={rows} />);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(50);
    expect(text(container)).toContain("1–50 de 120");
    fireEvent.click(screen.getByTitle("Última página"));
    expect(text(container)).toContain("101–120 de 120");
    fireEvent.change(screen.getByPlaceholderText("Buscar nome, chapa ou CPF"), { target: { value: "maria" } });
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(text(container)).toContain("1–1 de 1");
    fireEvent.click(screen.getByText("Limpar filtros"));
    expect(container.querySelectorAll("tbody tr")).toHaveLength(50);
  });

  it("prévia: coluna Dependente só no histórico", () => {
    const preview = [{ chave: "a", coligada: "7", chapa: "100", dependente: "0", evento: "7028", valorTotal: 1, qtdLinhas: 2 }];
    const { rerender } = render(<PreviewTable rows={preview} showDependente />);
    expect(screen.getByText("Dependente")).toBeTruthy();
    rerender(<PreviewTable rows={preview} showDependente={false} />);
    expect(screen.queryByText("Dependente")).toBeNull();
  });

  it("rodapé de paginação desabilita os limites", () => {
    const onPage = vi.fn();
    render(<TablePagination page={1} totalPages={3} total={120} from={1} to={50} pageSize={50} pageSizes={[25, 50]} onPageChange={onPage} onPageSizeChange={vi.fn()} />);
    expect((screen.getByTitle("Página anterior") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTitle("Próxima página"));
    expect(onPage).toHaveBeenCalledWith(2);
  });
});

describe('card "Seu plano"', () => {
  const plan = { code: "p200", name: "Plano 200", priceCents: 19900, maxLives: 200 };
  const up = { code: "p500", name: "Plano 500", livesLabel: "Até 500 vidas", priceCents: 39900 };

  it("perto do limite convida ao upgrade e chama a troca", () => {
    const onUpgrade = vi.fn();
    const { container } = render(
      <CurrentPlanCard plan={plan} usage={{ used: 170, limit: 200, source: "plan", outOfPlanLives: 0 }} nextDueLabel="01/01/2027" upgradePlan={up} canChange busy={false} onChangePlan={vi.fn()} onUpgrade={onUpgrade} />
    );
    expect(text(container)).toContain("170 de 200");
    expect(text(container)).toContain("Perto do limite de vidas");
    fireEvent.click(screen.getByText("Fazer upgrade para Plano 500"));
    expect(onUpgrade).toHaveBeenCalledWith("p500");
  });

  it("sem limite de vidas não cai no limite do plano (bug de 02/12/2026)", () => {
    const { container } = render(
      <CurrentPlanCard plan={plan} usage={{ used: 900, limit: null, source: "unlimited", outOfPlanLives: 0 }} nextDueLabel={null} upgradePlan={null} canChange busy={false} onChangePlan={vi.fn()} onUpgrade={vi.fn()} />
    );
    expect(text(container)).toContain("900 (sem limite)");
    expect(screen.queryByText(/Fazer upgrade/)).toBeNull();
  });

  it("sem troca liberada não mostra botões", () => {
    render(
      <CurrentPlanCard plan={plan} usage={{ used: 10, limit: 200, source: "plan", outOfPlanLives: 0 }} nextDueLabel={null} upgradePlan={up} canChange={false} busy={false} onChangePlan={vi.fn()} onUpgrade={vi.fn()} />
    );
    expect(screen.queryByText("Alterar plano")).toBeNull();
  });
});
