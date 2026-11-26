/**
 * =========================================================================================
 * ARQUIVO: src/app/page.tsx
 * CAMADA:  Presentation / Public Landing Page (SEO Avançado & Conversão B2B)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Vitrine pública do GenteSync voltada a Gestores de RH e Departamento Pessoal que operam
 * TOTVS RM e RM Labore. Apresenta a plataforma como um ecossistema modular de agentes,
 * destaca o módulo de Coparticipação Unimed e incorpora Dados Estruturados (JSON-LD) de
 * Organização, SoftwareApplication e FAQPage para máxima indexação orgânica no Google.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação da Landing Page inicial.
 * - [24/11/2026] v1.1.0: Remoção de new Date() para compatibilidade com Next.js 16.
 * - [25/11/2026] v2.0.0: Engenharia de SEO avançada (JSON-LD multi-schema, seção de
 *   arquitetura modular para futuros agentes, FAQ estruturado para RM Labore e HTML semântico).
 * =========================================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Blocks,
  CheckCircle2,
  FileSpreadsheet,
  HeartPulse,
  HelpCircle,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Automação de RH e Coparticipação Unimed para TOTVS RM (RM Labore)",
  description:
    "Automatize o Departamento Pessoal no TOTVS RM e RM Labore. Audite faturas Unimed, consolide verbas via Map-Reduce e integre no Histórico de Saúde e Envelope (PFMOVTEMP) com segurança.",
  alternates: {
    canonical: "/",
  },
};

const FAQ_ITEMS = [
  {
    question: "O GenteSync precisa instalar algum executável no servidor do TOTVS RM?",
    answer:
      "Não. O GenteSync opera 100% em nuvem e se comunica de forma segura com o seu TOTVS RM (RM Labore) utilizando as APIs REST nativas do ERP, sem exigir instalação de agentes locais.",
  },
  {
    question: "Como funciona a proteção contra lançamentos duplicados ou folha fechada?",
    answer:
      "Antes de gravar na tabela de movimento temporário (PFMOVTEMP) ou no Histórico de Assistência à Saúde, o motor consolida os valores por chapa e verba via Map-Reduce, aplica upsert silencioso e conta com botão de estorno em um clique.",
  },
  {
    question: "O GenteSync serve apenas para Coparticipação Unimed?",
    answer:
      "Não. A Coparticipação Unimed é o primeiro módulo operacional da plataforma. O GenteSync foi arquitetado como um ecossistema modular para receber novos agentes de RH e DP integrados ao TOTVS RM.",
  },
  {
    question: "Como as credenciais do meu TOTVS RM ficam protegidas?",
    answer:
      "Todas as senhas de integração são criptografadas no servidor com padrão AES-256-GCM antes da persistência, com isolamento multi-tenant via Row Level Security (RLS) e controle de permissões RBAC por perfil.",
  },
];

const jsonLdGraph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "GenteSync",
      url: "https://gentesync.vercel.app",
      description:
        "Plataforma SaaS modular de agentes inteligentes para automação de rotinas de RH e Departamento Pessoal integradas ao TOTVS RM.",
    },
    {
      "@type": "SoftwareApplication",
      name: "GenteSync",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: "https://gentesync.vercel.app",
      description:
        "Automação de rotinas de Departamento Pessoal para TOTVS RM e RM Labore, incluindo auditoria, saneamento e integração de coparticipação Unimed.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "BRL",
        description: "Teste gratuito para equipes de RH e Departamento Pessoal.",
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    },
  ],
};

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Dados Estruturados JSON-LD (Organization + SoftwareApplication + FAQPage) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdGraph) }}
      />

      {/* Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
              <Sparkles className="h-5 w-5" />
            </div>
            <span className="font-extrabold text-lg tracking-tight text-slate-900">
              GenteSync
            </span>
          </Link>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600"
          >
            <a href="#modulos" className="hover:text-slate-900 transition">
              Módulos
            </a>
            <a href="#como-funciona" className="hover:text-slate-900 transition">
              Como Funciona
            </a>
            <a href="#seguranca" className="hover:text-slate-900 transition">
              Segurança
            </a>
            <a href="#faq" className="hover:text-slate-900 transition">
              Dúvidas
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-semibold text-slate-700 hover:text-slate-900 px-3 py-2"
            >
              Entrar
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition shadow-xs"
            >
              Começar Agora
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 to-white pt-20 pb-24 px-6">
          <div className="max-w-4xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold mb-6">
              <Blocks className="h-3.5 w-3.5" />
              Plataforma Modular de Automação para TOTVS RM &amp; RM Labore
            </div>

            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-slate-900 leading-tight">
              Automatize o Departamento Pessoal no{" "}
              <span className="text-blue-600">TOTVS RM</span> sem planilhas manuais.
            </h1>

            <p className="mt-6 text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
              Do saneamento da fatura de <strong>coparticipação Unimed</strong> ao
              lançamento consolidado no <strong>RM Labore</strong>. Audite
              beneficiários, elimine erros de folha e ganhe horas em cada fechamento
              mensal.
            </p>

            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/login"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-base font-semibold transition shadow-sm"
              >
                Criar Conta Gratuita
                <ArrowRight className="h-5 w-5" />
              </Link>
              <a
                href="#como-funciona"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-base font-semibold transition"
              >
                Ver como funciona
              </a>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-6 text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Integração nativa via API REST do TOTVS RM
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Arquitetura modular para novos agentes de RH
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Controle de acesso RBAC e trilha de auditoria
              </span>
            </div>
          </div>
        </section>

        {/* Módulos & Engenharia do Produto */}
        <section id="modulos" className="py-20 px-6 border-t border-slate-100">
          <div className="max-w-6xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <h2 className="text-3xl font-bold text-slate-900">
                Engenharia feita para a rotina real do RM Labore
              </h2>
              <p className="mt-3 text-slate-600 text-sm md:text-base">
                Comece eliminando o maior gargalo do fechamento — a Coparticipação
                Unimed — sobre uma plataforma pronta para expandir novos módulos de RH.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <FeatureCard
                icon={FileSpreadsheet}
                title="Data Quality Automático"
                description="Valida CPF (módulo 11), datas de sinistro e valores inconsistentes no instante do upload da planilha Excel da operadora."
              />
              <FeatureCard
                icon={Zap}
                title="Raio-X Direto no TOTVS RM"
                description="Cruza cada beneficiário na base do RM Labore, separando automaticamente Ativos, Férias, Afastados e Demitidos antes da folha."
              />
              <FeatureCard
                icon={RotateCcw}
                title="Consolidação e Botão de Pânico"
                description="Agrupa eventos por chapa e verba via Map-Reduce, evita duplicidade no PFMOVTEMP e permite estornar lançamentos em 1 clique."
              />
            </div>

            {/* Destaque de Ecossistema Modular */}
            <div className="mt-10 rounded-2xl border border-blue-100 bg-blue-50/50 p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="flex items-start gap-4">
                <div className="h-11 w-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <HeartPulse className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    Ecossistema Modular GenteSync
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-1">
                    Coparticipação Unimed hoje, novos agentes de RH amanhã
                  </h3>
                  <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                    Uma única conexão segura com o seu TOTVS RM e uma única gestão de
                    equipe RBAC para plugar novos módulos de automação de benefícios,
                    auditoria de ponto e conferência de folha.
                  </p>
                </div>
              </div>
              <Link
                href="/login"
                className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition"
              >
                Acessar Plataforma
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Como Funciona */}
        <section
          id="como-funciona"
          className="py-20 px-6 bg-slate-50 border-t border-slate-200"
        >
          <div className="max-w-5xl mx-auto">
            <div className="text-center mb-14">
              <h2 className="text-3xl font-bold text-slate-900">
                Do Excel ao Contracheque no TOTVS RM em 3 passos
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {[
                {
                  step: "01",
                  title: "Conecte seu TOTVS RM",
                  desc: "No Wizard guiado, cadastre a URL e as credenciais de integração do seu RM e valide a comunicação em segundos.",
                },
                {
                  step: "02",
                  title: "Importe e Audite a Fatura",
                  desc: "Suba a planilha Unimed, visualize os KPIs financeiros, o Kanban da esteira e o Preview Sintético antes de gravar.",
                },
                {
                  step: "03",
                  title: "Sincronize Histórico e Folha",
                  desc: "Envie os lotes consolidados para o Histórico de Assistência à Saúde e para o Envelope de Pagamento com segurança total.",
                },
              ].map((item) => (
                <article
                  key={item.step}
                  className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs"
                >
                  <div className="text-xs font-extrabold text-blue-600 tracking-wider mb-2">
                    PASSO {item.step}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {item.desc}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Segurança Corporativa */}
        <section id="seguranca" className="py-20 px-6 border-t border-slate-200">
          <div className="max-w-4xl mx-auto bg-slate-900 text-white rounded-3xl p-8 md:p-12 flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-400 uppercase tracking-wider">
                <ShieldCheck className="h-4 w-4" />
                Arquitetura Multi-Tenant Segura
              </div>
              <h2 className="text-2xl md:text-3xl font-bold">
                Credenciais do RM protegidas com criptografia AES-256-GCM
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Isolamento total por empresa (Row Level Security), senhas nunca
                expostas no navegador, bloqueio de rotas administrativas no servidor e
                permissões granulares por perfil (Proprietário, Admin, Operador DP e
                Visualizador).
              </p>
            </div>

            <Link
              href="/login"
              className="shrink-0 inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition"
            >
              <Lock className="h-4 w-4" />
              Criar Conta Segura
            </Link>
          </div>
        </section>

        {/* FAQ Estruturado para SEO */}
        <section id="faq" className="py-20 px-6 bg-slate-50 border-t border-slate-200">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-12">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 uppercase tracking-wider mb-2">
                <HelpCircle className="h-4 w-4" />
                Perguntas Frequentes
              </div>
              <h2 className="text-3xl font-bold text-slate-900">
                Dúvidas sobre a integração com TOTVS RM
              </h2>
            </div>

            <div className="space-y-4">
              {FAQ_ITEMS.map((item) => (
                <article
                  key={item.question}
                  className="bg-white rounded-2xl border border-slate-200 p-6"
                >
                  <h3 className="text-base font-bold text-slate-900">
                    {item.question}
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    {item.answer}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 py-8 px-6 text-center text-xs text-slate-500">
        © 2026 GenteSync Enterprise. Plataforma de Automação de RH para TOTVS RM. Todos os direitos reservados.
      </footer>
    </div>
  );
}

/**
 * Card de destaque de funcionalidade na Landing Page.
 */
function FeatureCard({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <article className="bg-white rounded-2xl border border-slate-200 p-6 hover:border-blue-300 transition">
      <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-base font-bold text-slate-900 mb-2">{title}</h3>
      <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
    </article>
  );
}