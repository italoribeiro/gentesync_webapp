/**
 * =========================================================================================
 * ARQUIVO: src/components/plans/plans-showcase.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado: Vitrine Pública de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Vitrine de planos pronta para usar em qualquer página pública (Server Component), por exemplo a
 * home do site:
 *
 *   import { PlansShowcase } from "@/components/plans/plans-showcase";
 *   <PlansShowcase />
 *   <PlansShowcase title="Escolha seu plano" ctaHrefTemplate="/login?plano={plan}" ctaLabel="Assinar" />
 *
 * Mostra só planos PÚBLICOS à venda, com as campanhas em vigor, e busca os dados sozinha (cache de
 * alguns minutos; o painel atualiza na hora quando planos ou campanhas mudam). Cada cartão leva a
 * `ctaHrefTemplate` (`{plan}` = código do plano). Para montar outra disposição, use
 * `loadPublicPlanCards()` + `PlanGrid` ou `PlanCard` diretamente.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `lib/billing/public-catalog.ts`, `components/plans/plan-grid.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { Suspense } from "react";
import { loadPublicPlanCards } from "@/lib/billing/public-catalog";
import { PlanGrid } from "./plan-grid";

interface PlansShowcaseProps {
  title?: string;
  subtitle?: string;
  /** Destino de cada cartão; `{plan}` vira o código do plano. */
  ctaHrefTemplate?: string;
  ctaLabel?: string;
  /** Esconde descrição e benefícios dos cartões. */
  compact?: boolean;
}

async function ShowcaseGrid({ ctaHrefTemplate, ctaLabel, compact }: PlansShowcaseProps) {
  const plans = await loadPublicPlanCards();
  return <PlanGrid plans={plans} mode="cta" ctaHrefTemplate={ctaHrefTemplate} ctaLabel={ctaLabel} compact={compact} />;
}

function ShowcaseSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3" aria-hidden>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="h-56 rounded-2xl border border-slate-200 bg-slate-50 animate-pulse" />
      ))}
    </div>
  );
}

export function PlansShowcase({
  title = "Planos",
  subtitle = "Escolha pelo número de vidas que aparecem com coparticipação na sua fatura.",
  ctaHrefTemplate = "/login?plano={plan}",
  ctaLabel = "Começar agora",
  compact = false,
}: PlansShowcaseProps) {
  return (
    <section aria-labelledby="plans-showcase-title" className="space-y-4">
      {(title || subtitle) && (
        <header className="text-center space-y-1">
          {title && (
            <h2 id="plans-showcase-title" className="text-2xl font-bold text-slate-900">
              {title}
            </h2>
          )}
          {subtitle && <p className="text-sm text-slate-600">{subtitle}</p>}
        </header>
      )}
      <Suspense fallback={<ShowcaseSkeleton />}>
        <ShowcaseGrid ctaHrefTemplate={ctaHrefTemplate} ctaLabel={ctaLabel} compact={compact} />
      </Suspense>
    </section>
  );
}
