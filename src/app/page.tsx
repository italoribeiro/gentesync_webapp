/**
 * =========================================================================================
 * ARQUIVO: src/app/page.tsx
 * CAMADA:  Presentation / Public Landing Page (SEO & Conversão B2B)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Porta de entrada pública do GenteSync voltada a Gestores de RH e Departamento Pessoal
 * que utilizam TOTVS RM. Renderizada no servidor (SSR/Static) com Metadata API, OpenGraph
 * e JSON-LD (SoftwareApplication) para máxima indexação orgânica.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação da Landing Page com engenharia de SEO e CTAs para /login.
 * =========================================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  HeartPulse,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

export const metadata: Metadata = {
  title: "GenteSync | Automação de Coparticipação Unimed para TOTVS RM",
  description:
    "Elimine horas de planilhas manuais no Departamento Pessoal. Audite faturas Unimed, consolide valores via Map-Reduce e integre direto no Histórico e Envelope do TOTVS RM com segurança.",
  keywords: [
    "coparticipação unimed totvs rm",
    "automação departamento pessoal",
    "integração unimed rm labore",
    "lançamento coparticipação folha de pagamento",
    "software rh totvs rm",
    "gentesync",
  ],
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "GenteSync | Agentes Inteligentes para RH & TOTVS RM",
    description:
      "Importe, saneie e integre faturas de coparticipação Unimed direto no TOTVS RM em minutos — com auditoria automática e botão de pânico.",
    type: "website",
    locale: "pt_BR",
    siteName: "GenteSync",
  },
};

const jsonLdSchema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "GenteSync",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "Plataforma SaaS de agentes inteligentes para automação de rotinas de RH e integração nativa com TOTVS RM, incluindo saneamento e lançamento de coparticipação Unimed.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "BRL",
    description: "Teste gratuito de 14 dias para equipes de RH e DP.",
  },
};

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Structured Data (JSON-LD) para Google Rich Results */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSchema) }}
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

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#beneficios" className="hover:text-slate-900 transition">
              Recursos
            </a>
            <a href="#como-funciona" className="hover:text-slate-900 transition">
              Como Funciona
            </a>
            <a href="#seguranca" className="hover:text-slate-900 transition">
              Segurança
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
              <HeartPulse className="h-3.5 w-3.5" />
              Agente Coparticipação Unimed + TOTVS RM
            </div>

            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-slate-900 leading-tight">
              Feche a coparticipação Unimed no{" "}
              <span className="text-blue-600">TOTVS RM</span> em minutos, não em
              dias.
            </h1>

            <p className="mt-6 text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
              Chega de cruzar planilhas manualmente, errar verbas de dependentes ou
              lançar cobranças para demitidos. O GenteSync audita sua fatura,
              consolida os valores e integra direto no Histórico e Envelope do RM.
            </p>

            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/login"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-base font-semibold transition shadow-sm"
              >
                Testar Gratuitamente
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
                Sem instalar nada no servidor
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Integração via API REST nativa do RM
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Controle de acesso RBAC por perfil
              </span>
            </div>
          </div>
        </section>

        {/* Benefícios / Engenharia do Produto */}
        <section id="beneficios" className="py-20 px-6 border-t border-slate-100">
          <div className="max-w-6xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <h2 className="text-3xl font-bold text-slate-900">
                Feito para a rotina real do Departamento Pessoal
              </h2>
              <p className="mt-3 text-slate-600 text-sm md:text-base">
                Cada etapa foi desenhada para blindar o fechamento da folha contra
                erros humanos, duplicidades e passivos trabalhistas.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <FeatureCard
                icon={FileSpreadsheet}
                title="Data Quality Automático"
                description="Valida CPF (módulo 11), datas de sinistro e valores negativos no instante do upload da planilha Excel da Unimed."
              />
              <FeatureCard
                icon={Zap}
                title="Raio-X e Auditoria no RM"
                description="Cruza cada beneficiário direto na base do TOTVS RM, separando automaticamente Ativos, Férias, Afastados e Demitidos."
              />
              <FeatureCard
                icon={RotateCcw}
                title="Upsert Silencioso e Botão de Pânico"
                description="Consolida exames por chapa/verba antes do envio, evita chave duplicada e permite estornar lançamentos no RM em 1 clique."
              />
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
                Do Excel ao Contracheque em 3 passos
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {[
                {
                  step: "01",
                  title: "Conecte seu TOTVS RM",
                  desc: "No Wizard guiado, cadastre a URL e as credenciais de integração do seu RM e valide a conexão em segundos.",
                },
                {
                  step: "02",
                  title: "Importe e Audite a Fatura",
                  desc: "Suba a planilha Unimed, visualize os KPIs financeiros, o Kanban da esteira e o Preview Sintético antes de gravar.",
                },
                {
                  step: "03",
                  title: "Sincronize Histórico e Folha",
                  desc: "Envie os lotes consolidados para o Histórico de Assistência à Saúde e para o Envelope de Pagamento com disjuntor de período fechado.",
                },
              ].map((item) => (
                <div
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
                </div>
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
                Suas credenciais do RM protegidas com criptografia AES-256-GCM
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Isolamento total por organização (Row Level Security), senhas nunca
                expostas no navegador e permissões granulares por perfil (Owner,
                Admin, Operador DP e Visualizador).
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
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 py-8 px-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} GenteSync Enterprise. Todos os direitos
        reservados.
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
    <div className="bg-white rounded-2xl border border-slate-200 p-6 hover:border-blue-300 transition">
      <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-base font-bold text-slate-900 mb-2">{title}</h3>
      <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
    </div>
  );
}