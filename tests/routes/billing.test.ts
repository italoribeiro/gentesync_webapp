// @vitest-environment node
/**
 * Cobrança com banco (Supabase falso em memória) e Asaas simulados: webhook (token, eventos de
 * terceiros, pagamento confirmado, idempotência) e troca de plano (empresa sem plano, assinatura
 * manual, upgrade com cobrança da diferença). Nada sai da máquina.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createFakeDb, type FakeDb } from "../helpers/fake-supabase";

const ORG = "11111111-1111-4111-8111-111111111111";

const h = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  createPayment: vi.fn(),
  syncPricing: vi.fn(),
  releaseOutOfPlan: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: async () => {}, cacheLife() {}, cacheTag() {}, revalidateTag() {} }));
vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeClient } = await import("../helpers/fake-supabase");
  return { createAdminClient: () => createFakeClient(h.db) };
});
// Bordas com o Asaas: nunca chamar a API de verdade.
vi.mock("@/lib/billing/asaas/payments", () => ({ createAsaasPayment: h.createPayment }));
vi.mock("@/lib/billing/asaas/subscriptions", () => ({ createAsaasSubscription: vi.fn(), deleteAsaasSubscription: vi.fn() }));
vi.mock("@/lib/billing/pricing-sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/pricing-sync")>()),
  syncSubscriptionPricing: h.syncPricing,
  syncSubscriptionPricingSafely: h.syncPricing,
}));
vi.mock("@/lib/plan-usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/plan-usage")>()),
  releaseOutOfPlanRowsSafely: h.releaseOutOfPlan,
}));

process.env.ASAAS_WEBHOOK_TOKEN = "token-de-teste";
const webhookRoute = await import("@/app/api/webhooks/billing/route");
const { previewPlanChange, requestPlanChange } = await import("@/lib/billing/plan-change");

const plan = (id: string, code: string, price: number, lives: number) => ({
  id,
  code,
  name: `Plano ${lives}`,
  price_cents: price,
  currency: "BRL",
  billing_cycle: "monthly",
  checkout_enabled: true,
  max_lives: lives,
  sort_order: lives,
  description: null,
  features: [],
  highlight_label: null,
  is_public: true,
  is_active: true,
  archived_at: null,
  module_slug: "coparticipacao",
});

function seed(subscription: Record<string, unknown>) {
  h.db = createFakeDb({
    plans: [plan("p50", "copart_50", 9900, 50), plan("p200", "copart_200", 19900, 200), plan("p500", "copart_500", 39900, 500)],
    plan_assignments: [],
    module_subscriptions: [
      {
        id: "sub-1",
        organization_id: ORG,
        module_slug: "coparticipacao",
        status: "active",
        provider: "asaas",
        plan_id: "p200",
        external_customer_id: "cus_1",
        external_subscription_id: "sub_asaas_1",
        current_period_end: "2027-01-02T02:59:59+00:00",
        past_due_since: null,
        canceled_at: null,
        courtesy_until: null,
        contracted_price_cents: 19900,
        pending_plan_id: null,
        pending_plan_effective_on: null,
        cancel_requested_at: null,
        ...subscription,
      },
    ],
    billing_settings: [{ key: "first_due_days", value: "3" }],
    billing_events: [],
    billing_expected_charges: [],
    subscription_discounts: [],
    plan_changes: [],
  });
  h.db.unique.billing_events = [["provider", "external_event_id"]];
}

beforeEach(() => {
  seed({});
  h.createPayment.mockReset();
  h.syncPricing.mockReset();
  h.releaseOutOfPlan.mockReset();
});

async function webhook(body: unknown, token = "token-de-teste") {
  const res = await webhookRoute.POST(
    new NextRequest("http://localhost/api/webhooks/billing", {
      method: "POST",
      headers: { "asaas-access-token": token, "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
  return { status: res.status, body: await res.json() };
}

const paid = (eventId: string, paymentId = "pay_1") => ({
  id: eventId,
  event: "PAYMENT_RECEIVED",
  payment: { id: paymentId, subscription: "sub_asaas_1", status: "RECEIVED", value: 199, dueDate: "2027-01-01", deleted: false },
});

describe("webhook do Asaas", () => {
  it("recusa token errado ou ausente (401) sem gravar nada", async () => {
    expect((await webhook(paid("evt_1"), "errado")).status).toBe(401);
    expect((await webhook(paid("evt_1"), "")).status).toBe(401);
    expect(h.db.tables.billing_events).toHaveLength(0);
  });

  it("ignora evento de assinatura que não é do GenteSync (conta compartilhada)", async () => {
    const res = await webhook({ ...paid("evt_2"), payment: { ...paid("evt_2").payment, subscription: "sub_de_outro_produto" } });
    expect(res.body.outcome).toBe("ignored");
    expect(h.db.tables.billing_events).toHaveLength(0);
  });

  it("pagamento confirmado estende o período pago e registra no razão", async () => {
    const res = await webhook(paid("evt_3"));
    expect(res.body.outcome).toBe("processed");
    const sub = h.db.tables.module_subscriptions[0];
    // Vencimento 01/01 pago: período até 01/02 23:59 de Brasília (o banco mostra em UTC: 02/02 02:59).
    expect(new Date(String(sub.current_period_end)).toISOString()).toBe("2027-02-02T02:59:59.000Z");
    expect(h.db.tables.billing_expected_charges.find((c) => c.external_charge_id === "pay_1")).toMatchObject({ status: "confirmed" });
    expect(h.db.tables.billing_events[0].processed_at).toBeTruthy();
  });

  it("o mesmo evento reenviado é reconhecido e não processa de novo", async () => {
    await webhook(paid("evt_4"));
    const periodo = h.db.tables.module_subscriptions[0].current_period_end;
    const again = await webhook(paid("evt_4"));
    expect(again.body.outcome).toBe("duplicate");
    expect(h.db.tables.billing_events).toHaveLength(1);
    expect(h.db.tables.module_subscriptions[0].current_period_end).toBe(periodo);
  });

  it("assinatura excluída no Asaas cancela", async () => {
    await webhook({ id: "evt_5", event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_asaas_1" } });
    expect(h.db.tables.module_subscriptions[0].status).toBe("canceled");
  });
});

describe("troca de plano", () => {
  it("upgrade de assinatura do Asaas cobra a diferença proporcional", async () => {
    h.createPayment.mockResolvedValue({ requestId: "req-1", data: { id: "pay_prorata", invoiceUrl: "https://asaas/x" } });
    seed({ current_period_end: `${new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10)}T02:59:59+00:00` });
    const result = await requestPlanChange(ORG, "coparticipacao", "copart_500", { origin: "customer", requestedBy: "u1" });
    expect(result.kind).toBe("upgrade");
    expect(result.mode).toBe("immediate_prorated");
    expect(result.prorationCents).toBeGreaterThan(0);
    expect(h.createPayment).toHaveBeenCalledOnce();
    expect(h.db.tables.module_subscriptions[0].plan_id).toBe("p500");
    expect(h.db.tables.billing_expected_charges[0]).toMatchObject({ charge_kind: "proration", external_charge_id: "pay_prorata" });
  });

  it("empresa sem plano (ativação manual): o painel define o plano inicial sem cobrança", async () => {
    seed({ provider: "manual", plan_id: null, external_customer_id: null, external_subscription_id: null, current_period_end: null, contracted_price_cents: null });
    const preview = await previewPlanChange(ORG, "coparticipacao", "copart_50", "admin", null);
    expect(preview.fromPlan).toBeNull();
    expect(preview.mode).toBe("immediate_free");
    const result = await requestPlanChange(ORG, "coparticipacao", "copart_50", { origin: "admin", requestedBy: "admin-1" });
    expect(result.prorationCents).toBe(0);
    expect(h.createPayment).not.toHaveBeenCalled();
    expect(h.db.tables.module_subscriptions[0]).toMatchObject({ plan_id: "p50", provider: "manual" });
    expect(h.db.tables.plan_changes[0]).toMatchObject({ from_plan_id: null, status: "applied" });
  });

  it("o cliente sem plano não troca (orientado a assinar)", async () => {
    seed({ provider: "manual", plan_id: null, current_period_end: null });
    await expect(previewPlanChange(ORG, "coparticipacao", "copart_50", "customer", null)).rejects.toThrow(/não tem um plano/);
  });

  it("upgrade de assinatura manual nunca cobra (antes trocava o plano e falhava depois)", async () => {
    seed({ provider: "manual", plan_id: "p50", external_customer_id: null, external_subscription_id: null, current_period_end: null });
    const result = await requestPlanChange(ORG, "coparticipacao", "copart_500", { origin: "admin", requestedBy: "admin-1" });
    expect(result.mode).toBe("immediate_free");
    expect(h.createPayment).not.toHaveBeenCalled();
    expect(h.db.tables.module_subscriptions[0].plan_id).toBe("p500");
  });

  it("mesmo plano é recusado", async () => {
    await expect(previewPlanChange(ORG, "coparticipacao", "copart_200", "admin", null)).rejects.toThrow(/já é o plano atual/);
  });
});
