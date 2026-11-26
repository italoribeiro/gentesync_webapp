/**
 * =========================================================================================
 * ARQUIVO: src/app/robots.ts
 * CAMADA:  SEO Technical Infrastructure (Crawler Directives)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Gera dinamicamente `/robots.txt` autorizando a indexação da Landing Page pública (`/`)
 * e bloqueando o rastreamento de rotas privadas do painel, autenticação e endpoints `/api`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação da política de rastreamento e vínculo com sitemap.xml.
 * =========================================================================================
 */

import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/dashboard",
          "/agents/",
          "/history",
          "/settings/",
          "/login",
        ],
      },
    ],
    sitemap: "https://gentesync.vercel.app/sitemap.xml",
    host: "https://gentesync.vercel.app",
  };
}