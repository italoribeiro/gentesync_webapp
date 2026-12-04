/**
 * =========================================================================================
 * ARQUIVO: src/app/layout.tsx
 * CAMADA:  Presentation / Root Layout & Global SEO Metadata
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Define a casca HTML raiz em português do Brasil (`pt-BR`), carrega a tipografia Inter e
 * configura a Metadata API global (`metadataBase`, `title.template`, OpenGraph, Twitter
 * Cards e diretivas de indexação) para máxima autoridade orgânica nos buscadores.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Layout inicial gerado pelo create-next-app.
 * - [25/11/2026] v2.0.0: Substituição completa de metadados padrão por SEO Enterprise
 *   focado em TOTVS RM, RM Labore e automação modular de RH/DP.
 * =========================================================================================
 */

import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ConfirmDialogProvider } from "@/components/confirm-dialog";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const SITE_URL = "https://gentesync.vercel.app";

export const viewport: Viewport = {
  themeColor: "#2563eb",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "GenteSync | Automação de RH e Folha para TOTVS RM & RM Labore",
    template: "%s | GenteSync",
  },
  description:
    "Plataforma SaaS modular de agentes inteligentes para Departamento Pessoal e RH que usam TOTVS RM (RM Labore). Automatize coparticipação Unimed, auditoria de benefícios e lançamentos na folha sem planilhas manuais.",
  applicationName: "GenteSync",
  authors: [{ name: "GenteSync Engineering", url: SITE_URL }],
  creator: "GenteSync Enterprise",
  publisher: "GenteSync Enterprise",
  category: "Business Software",
  keywords: [
    "TOTVS RM",
    "RM Labore",
    "automação departamento pessoal",
    "coparticipação unimed totvs rm",
    "integração unimed rm labore",
    "lançamento coparticipação folha de pagamento",
    "PFMOVTEMP totvs rm",
    "software rh totvs rm",
    "auditoria folha de pagamento",
    "gentesync",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: SITE_URL,
    siteName: "GenteSync",
    title: "GenteSync | Agentes Inteligentes para RH & TOTVS RM (RM Labore)",
    description:
      "Elimine retrabalho manual no Departamento Pessoal. Audite faturas Unimed, consolide verbas e integre direto no Histórico de Saúde e Envelope do TOTVS RM com segurança AES-256.",
  },
  twitter: {
    card: "summary_large_image",
    title: "GenteSync | Automação de RH para TOTVS RM & RM Labore",
    description:
      "Plataforma modular para RH e DP: saneamento de planilhas, auditoria automática e integração nativa via API REST com o TOTVS RM.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="font-sans antialiased bg-white text-slate-900">
        <ConfirmDialogProvider>{children}</ConfirmDialogProvider>
      </body>
    </html>
  );
}