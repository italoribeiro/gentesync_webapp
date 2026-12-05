/**
 * Preparação comum dos testes: desmonta as telas renderizadas depois de cada teste.
 */
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
});