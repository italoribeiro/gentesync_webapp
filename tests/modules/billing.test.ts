// @vitest-environment node
/**
 * Regras puras de cobrança: preço por data e descontos, troca de plano, acesso ao módulo,
 * próximo ciclo (reajuste) e o card "Seu plano".
 */
import { describe, expect, it } from "vitest";
import {
  addMonthsToDate,
  bestDiscountOn,
  courtesyCovers,
  discountedCents,
  discountSituation,
  MIN_CHARGE_CENTS,
  priceOnDate,
  validateDiscount,
  type DiscountRule,
} from "@/modules/billing/pricing";
import { classifyPlanChange, prorateUpgrade } from "@/modules/billing/plan-change";
import {
  canOperateRun,
  canUploadNewRun,
  evaluateModuleAccess,
  type ModuleSubscriptionSnapshot,
} from "@/modules/billing/module-access";
import { chargesForNextCycle, paidThroughDateOf } from "@/modules/admin/price-change";
import { nextPlanUp, upgradeNudge, usageLevel, usagePercent } from "@/modules/billing/plan-usage-view";
import type { PlanCardView } from "@/modules/billing/plan-catalog";

const rule = (over: Partial<DiscountRule>): DiscountRule => ({
  id: "r",
  kind: "percent",
  percentOff: 10,
  amountOffCents: null,
  priceCents: null,
  startsOn: "2026-01-01",
  endsOn: null,
  createdAt: "2026-01-01T00:00:00Z",
  ...over,
});

describe("preço e descontos", () => {
  it("aplica % e R$ e respeita o mínimo do Asaas", () => {
    expect(discountedCents(19900, rule({ percentOff: 20 }))).toBe(15920);
    expect(discountedCents(19900, rule({ kind: "fixed", percentOff: null, amountOffCents: 3000 }))).toBe(16900);
    expect(discountedCents(19900, null)).toBe(19900);
    expect(MIN_CHARGE_CENTS).toBe(500);
  });

  it("vale só o maior desconto do dia (não acumula)", () => {
    const rules = [rule({ id: "a", percentOff: 10 }), rule({ id: "b", kind: "fixed", percentOff: null, amountOffCents: 5000 })];
    expect(bestDiscountOn(19900, rules, "2026-06-01")?.id).toBe("b");
    expect(priceOnDate(19900, rules, "2026-06-01")).toBe(14900);
  });

  it("janela do desconto: começa no início e termina antes do fim", () => {
    const r = rule({ startsOn: "2026-03-01", endsOn: "2026-06-01" });
    expect(priceOnDate(10000, [r], "2026-02-28")).toBe(10000);
    expect(priceOnDate(10000, [r], "2026-03-01")).toBe(9000);
    expect(priceOnDate(10000, [r], "2026-06-01")).toBe(10000);
    expect(discountSituation(r, "2026-02-01")).toBe("scheduled");
    expect(discountSituation(r, "2026-04-01")).toBe("active");
    expect(discountSituation(r, "2026-06-01")).toBe("ended");
  });

  it("cortesia cobre vencimentos antes do fim", () => {
    expect(courtesyCovers("2026-12-10", "2026-12-09")).toBe(true);
    expect(courtesyCovers("2026-12-10", "2026-12-10")).toBe(false);
    expect(courtesyCovers(null, "2026-12-01")).toBe(false);
  });

  it("valida o valor do desconto", () => {
    expect(validateDiscount(19900, "percent", 0)).not.toBeNull();
    expect(validateDiscount(19900, "percent", 101)).not.toBeNull();
    expect(validateDiscount(19900, "percent", 20)).toBeNull();
  });

  it("soma meses mantendo o fim do mês", () => {
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsToDate("2026-11-15", 3)).toBe("2027-02-15");
  });
});

describe("troca de plano", () => {
  it("classifica pelo preço de tabela", () => {
    expect(classifyPlanChange(19900, 39900)).toBe("upgrade");
    expect(classifyPlanChange(39900, 19900)).toBe("downgrade");
    expect(classifyPlanChange(19900, 19900)).toBe("lateral");
  });

  it("diferença proporcional: ciclo inteiro e meio ciclo", () => {
    const full = prorateUpgrade({ oldEffectiveCents: 19900, newEffectiveCents: 39900, periodStart: "2026-12-01", periodEnd: "2027-01-01", today: "2026-12-01" });
    expect(full).toMatchObject({ cents: 20000, remainingDays: 31, cycleDays: 31, chargeable: true });
    const half = prorateUpgrade({ oldEffectiveCents: 10000, newEffectiveCents: 20000, periodStart: "2026-04-01", periodEnd: "2026-05-01", today: "2026-04-16" });
    expect(half.remainingDays).toBe(15);
    expect(half.cents).toBe(5000);
  });

  it("diferença abaixo de R$ 5,00 não é cobrada", () => {
    const tiny = prorateUpgrade({ oldEffectiveCents: 10000, newEffectiveCents: 10300, periodStart: "2026-04-01", periodEnd: "2026-05-01", today: "2026-04-16" });
    expect(tiny.chargeable).toBe(false);
  });
});

describe("acesso ao módulo", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  const snap = (over: Partial<ModuleSubscriptionSnapshot>): ModuleSubscriptionSnapshot => ({
    status: "inactive",
    pastDueSince: null,
    currentPeriodEnd: null,
    freeRunId: null,
    freeLoadCompletedAt: null,
    ...over,
  });

  it("sem assinatura: carga grátis disponível, depois em andamento e consumida", () => {
    expect(evaluateModuleAccess(null, 5, now).state).toBe("free_available");
    const running = evaluateModuleAccess(snap({ freeRunId: "run-1" }), 5, now);
    expect(running.state).toBe("free_in_progress");
    expect(canOperateRun(running, "run-1")).toBe(true);
    expect(canOperateRun(running, "outra")).toBe(false);
    const done = evaluateModuleAccess(snap({ freeRunId: "run-1", freeLoadCompletedAt: "2026-12-01T00:00:00Z" }), 5, now);
    expect(done.state).toBe("free_consumed");
    expect(done.isLocked).toBe(true);
  });

  it("em atraso: carência e depois bloqueio", () => {
    expect(evaluateModuleAccess(snap({ status: "past_due", pastDueSince: "2026-12-01T00:00:00Z" }), 5, now).state).toBe("past_due_grace");
    expect(evaluateModuleAccess(snap({ status: "past_due", pastDueSince: "2026-11-20T00:00:00Z" }), 5, now).state).toBe("blocked");
  });

  it("cancelada: acesso até o fim do período pago", () => {
    expect(evaluateModuleAccess(snap({ status: "canceled", currentPeriodEnd: "2027-01-01T00:00:00Z" }), 5, now).state).toBe("subscribed");
    expect(evaluateModuleAccess(snap({ status: "canceled", currentPeriodEnd: "2026-11-01T00:00:00Z" }), 5, now).state).toBe("blocked");
  });

  it("cortesia libera mesmo com cobrança em atraso", () => {
    const a = evaluateModuleAccess(snap({ status: "past_due", pastDueSince: "2026-10-01T00:00:00Z", courtesyUntil: "2027-01-01T00:00:00Z" }), 5, now);
    expect(a.state).toBe("subscribed");
    expect(canUploadNewRun(a)).toBe(true);
  });
});

describe("cobrança do próximo ciclo (reajuste, upgrade, desconto)", () => {
  const c = (id: string, status: string, dueDate: string, deleted = false) => ({ id, status, dueDate, deleted });

  it("pendente depois da última paga", () => {
    expect(chargesForNextCycle([c("a", "RECEIVED", "2026-12-01"), c("b", "PENDING", "2027-01-01")])).toEqual(["b"]);
  });

  it("primeira fatura sem período pago não muda", () => {
    expect(chargesForNextCycle([c("b", "PENDING", "2026-12-05")], null)).toEqual([]);
  });

  it("assinatura reativada: vale o fim do período pago (bug de 02/12/2026)", () => {
    const list = [c("b", "PENDING", "2027-01-01"), c("x", "PENDING", "2027-02-01"), c("y", "PENDING", "2026-12-20"), c("z", "PENDING", "2027-01-01", true)];
    expect(chargesForNextCycle(list, "2027-01-01")).toEqual(["b", "x"]);
    expect(paidThroughDateOf("2027-01-02T02:59:59+00:00")).toBe("2027-01-01");
  });
});

describe('card "Seu plano"', () => {
  const p = (code: string, maxLives: number | null, priceCents: number, checkoutEnabled = true) =>
    ({ code, name: code, maxLives, priceCents, checkoutEnabled, livesLabel: "" }) as PlanCardView;
  const plans = [p("p100", 100, 9900), p("p200", 200, 19900), p("p500", 500, 39900), p("ilim", null, 99900), p("consulta", 1000, 0, false)];

  it("faixas de uso", () => {
    expect(usageLevel(79, 100)).toBe("ok");
    expect(usageLevel(80, 100)).toBe("near");
    expect(usageLevel(100, 100)).toBe("full");
    expect(usageLevel(999, null)).toBe("ok");
    expect(usagePercent(150, 100)).toBe(100);
  });

  it("sugere o menor plano contratável com mais vidas", () => {
    expect(nextPlanUp(plans, "p100", 100)?.code).toBe("p200");
    expect(nextPlanUp(plans, "p500", 500)?.code).toBe("ilim");
    expect(nextPlanUp(plans, "ilim", null)).toBeNull();
  });

  it("convite ao upgrade", () => {
    expect(upgradeNudge(10, 200, 0)).toBeNull();
    expect(upgradeNudge(10, 200, 3)?.text).toMatch(/^3 vidas ficaram/);
    expect(upgradeNudge(10, 200, 1)?.text).toMatch(/^1 vida ficou/);
    expect(upgradeNudge(170, 200, 0)?.title).toBe("Perto do limite de vidas");
    expect(upgradeNudge(200, 200, 0)?.title).toBe("Limite de vidas atingido");
  });
});
