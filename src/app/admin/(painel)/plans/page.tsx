"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/plans/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Planos e Promoções)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  2.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Gestão da oferta do módulo Coparticipação em abas: Planos (cadastro completo), Campanhas e Cupons.
 * Cada aba é um componente próprio.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `components/PlansTab.tsx`, `components/segmented-control.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação (edição dos planos fixos).
 * - [01/12/2026] v2.0.0: Planos dinâmicos (tabela compacta, painel lateral, prévia da vitrine).
 * - [01/12/2026] v2.1.0: Aba Campanhas.
 * - [01/12/2026] v2.2.0: Aba Cupons.
 * =========================================================================================
 */

import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { SegmentedControl } from "@/components/segmented-control";
import { PlansTab } from "./components/PlansTab";
import { CampaignsTab } from "./components/CampaignsTab";
import { CouponsTab } from "./components/CouponsTab";

type Tab = "plans" | "campaigns" | "coupons";

export default function AdminPlansPage() {
  const [tab, setTab] = useState<Tab>("plans");

  return (
    <div className="max-w-7xl space-y-6">
      <PageHeader
        title="Planos e promoções"
        description="Módulo Coparticipação: planos à venda, vitrine e ofertas."
      />
      <SegmentedControl<Tab>
        ariaLabel="Seções"
        value={tab}
        onChange={setTab}
        options={[
          { value: "plans", label: "Planos" },
          { value: "campaigns", label: "Campanhas" },
          { value: "coupons", label: "Cupons" },
        ]}
      />
      {tab === "plans" && <PlansTab />}
      {tab === "campaigns" && <CampaignsTab />}
      {tab === "coupons" && <CouponsTab />}
    </div>
  );
}
