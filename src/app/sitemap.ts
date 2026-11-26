/**
 * =========================================================================================
 * ARQUIVO: src/app/sitemap.ts
 * CAMADA:  SEO Technical Infrastructure (XML Sitemap)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Publica o mapa XML das rotas públicas indexáveis do GenteSync para descoberta rápida
 * pelo Google Search Console e demais mecanismos de busca.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do sitemap inicial com data estática compatível com Next 16.
 * =========================================================================================
 */

import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://gentesync.vercel.app",
      lastModified: "2026-11-25",
      changeFrequency: "weekly",
      priority: 1.0,
    },
  ];
}