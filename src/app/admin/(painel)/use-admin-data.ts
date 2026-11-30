/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/use-admin-data.ts
 * CAMADA:  Presentation / Hook (Carregamento das Telas do Painel)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Carrega os dados de uma tela do painel ao montar e quando `key` muda; `reload()` busca de
 * novo (ex.: depois de salvar). Erros viram texto para a tela mostrar.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/app/admin/(painel)/**`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useCallback, useEffect, useRef, useState } from "react";

export function useAdminData<T>(loader: () => Promise<T>, key = "") {
  const loaderRef = useRef(loader);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    loaderRef.current = loader;
  });

  useEffect(() => {
    let cancelled = false;
    loaderRef.current()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Falha ao carregar."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [key, version]);

  const reload = useCallback(() => {
    setLoading(true);
    setVersion((value) => value + 1);
  }, []);

  return { data, error, loading, reload };
}
