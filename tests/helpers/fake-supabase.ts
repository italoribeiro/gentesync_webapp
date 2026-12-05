/**
 * =========================================================================================
 * ARQUIVO: tests/helpers/fake-supabase.ts
 * CAMADA:  Testes automatizados (Supabase falso em memória)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    04/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Substitui o cliente do Supabase nos testes das rotas (Etapa 2): tabelas em memória e o mesmo
 * encadeamento do supabase-js (`from().select().eq()...`, `insert/update/delete/upsert`, `rpc`).
 * Reproduz o limite de 1.000 linhas por consulta do PostgREST (sem `range`/`limit`), que já causou
 * bugs reais. Qualquer recurso não implementado LANÇA erro, para nenhum teste passar por engano.
 * `calls` registra cada consulta (tabela, operação, filtros) para os testes conferirem.
 *
 * CHANGELOG:
 * - [04/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;
type Op = "select" | "insert" | "update" | "delete" | "upsert";

/** Limite padrão de linhas por consulta do PostgREST (Supabase). */
export const POSTGREST_MAX_ROWS = 1000;

export interface FakeCall {
  table: string;
  op: Op;
  filters: string[];
  rows: number;
}

export interface FakeDb {
  tables: Record<string, Row[]>;
  calls: FakeCall[];
  rpc: Record<string, (args: Record<string, unknown>) => unknown>;
  /** Índices únicos por tabela (lista de colunas): o insert repetido devolve o erro 23505, como o Postgres. */
  unique: Record<string, string[][]>;
}

export function createFakeDb(tables: Record<string, Row[]> = {}): FakeDb {
  return { tables, calls: [], rpc: {}, unique: {} };
}

let nextId = 1_000_000;

class Query implements PromiseLike<{ data: unknown; error: unknown; count: number | null }> {
  private filters: Filter[] = [];
  private filterNames: string[] = [];
  private op: Op = "select";
  private payload: Row[] | Row | null = null;
  private columns = "*";
  private countMode = false;
  private head = false;
  private orderBy: { column: string; ascending: boolean }[] = [];
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private limitN: number | null = null;
  private singleMode: "one" | "maybe" | null = null;
  private returning = false;
  private upsertOptions: { onConflict?: string; ignoreDuplicates?: boolean } = {};

  constructor(
    private readonly db: FakeDb,
    private readonly table: string
  ) {}

  private get rows(): Row[] {
    if (!this.db.tables[this.table]) this.db.tables[this.table] = [];
    return this.db.tables[this.table];
  }

  select(columns = "*", options?: { count?: string; head?: boolean }) {
    if (this.op === "select") this.columns = columns;
    else this.returning = true;
    this.countMode = options?.count === "exact";
    this.head = Boolean(options?.head);
    return this;
  }
  insert(values: Row | Row[]) {
    this.op = "insert";
    this.payload = values;
    return this;
  }
  update(values: Row) {
    this.op = "update";
    this.payload = values;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  upsert(values: Row | Row[], options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.op = "upsert";
    this.payload = values;
    this.upsertOptions = options;
    return this;
  }

  private add(name: string, filter: Filter) {
    this.filters.push(filter);
    this.filterNames.push(name);
    return this;
  }
  eq(column: string, value: unknown) {
    return this.add(`${column}=${String(value)}`, (row) => row[column] === value);
  }
  neq(column: string, value: unknown) {
    return this.add(`${column}!=${String(value)}`, (row) => row[column] !== value);
  }
  in(column: string, values: readonly unknown[]) {
    return this.add(`${column} in (${values.length})`, (row) => values.includes(row[column]));
  }
  is(column: string, value: null) {
    return this.add(`${column} is null`, (row) => (row[column] ?? null) === value);
  }
  not(column: string, operator: string, value: unknown) {
    if (operator !== "is" || value !== null) throw new Error(`fake-supabase: not(${operator}) não implementado`);
    return this.add(`${column} not null`, (row) => row[column] !== null && row[column] !== undefined);
  }
  gte(column: string, value: string | number) {
    return this.add(`${column}>=${value}`, (row) => (row[column] as string | number) >= value);
  }
  lte(column: string, value: string | number) {
    return this.add(`${column}<=${value}`, (row) => (row[column] as string | number) <= value);
  }
  gt(column: string, value: string | number) {
    return this.add(`${column}>${value}`, (row) => (row[column] as string | number) > value);
  }
  lt(column: string, value: string | number) {
    return this.add(`${column}<${value}`, (row) => (row[column] as string | number) < value);
  }
  order(column: string, options: { ascending?: boolean } = {}) {
    this.orderBy.push({ column, ascending: options.ascending !== false });
    return this;
  }
  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  singleRow(): any {
    this.singleMode = "one";
    return this;
  }

  private matches(): Row[] {
    return this.rows.filter((row) => this.filters.every((f) => f(row)));
  }

  private project(row: Row): Row {
    if (this.columns.trim() === "*") return { ...row };
    const out: Row = {};
    for (const raw of this.columns.split(",")) {
      const column = raw.trim();
      if (!column) continue;
      if (/[()]/.test(column)) throw new Error(`fake-supabase: select com relação não implementado (${column})`);
      out[column] = row[column] ?? null;
    }
    return out;
  }

  private execute(): { data: unknown; error: unknown; count: number | null } {
    const call: FakeCall = { table: this.table, op: this.op, filters: [...this.filterNames], rows: 0 };
    this.db.calls.push(call);

    if (this.op === "insert" || this.op === "upsert") {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
      const keys = this.upsertOptions.onConflict?.split(",").map((k) => k.trim());
      const written: Row[] = [];
      for (const value of list) {
        const row: Row = { id: value.id ?? nextId++, ...value };
        const existing = keys ? this.rows.find((r) => keys.every((k) => r[k] === row[k])) : undefined;
        const violated = (this.db.unique[this.table] ?? []).some((cols) => this.rows.some((r) => r !== existing && cols.every((c) => r[c] === row[c])));
        if (this.op === "insert" && violated) return { data: null, error: { code: "23505", message: "duplicate key" }, count: null };
        if (existing) {
          if (this.op === "insert") return { data: null, error: { code: "23505", message: "duplicate key" }, count: null };
          if (!this.upsertOptions.ignoreDuplicates) Object.assign(existing, value);
          written.push(existing);
        } else {
          this.rows.push(row);
          written.push(row);
        }
      }
      call.rows = written.length;
      return this.finish(written);
    }

    if (this.op === "update") {
      const hit = this.matches();
      for (const row of hit) Object.assign(row, this.payload);
      call.rows = hit.length;
      return this.finish(hit);
    }

    if (this.op === "delete") {
      const hit = this.matches();
      this.db.tables[this.table] = this.rows.filter((row) => !hit.includes(row));
      call.rows = hit.length;
      return this.finish(hit);
    }

    let result = this.matches();
    for (const { column, ascending } of [...this.orderBy].reverse()) {
      result = [...result].sort((a, b) => {
        const x = a[column] as string | number;
        const y = b[column] as string | number;
        return (x < y ? -1 : x > y ? 1 : 0) * (ascending ? 1 : -1);
      });
    }
    const total = result.length;
    if (this.rangeFrom !== null && this.rangeTo !== null) result = result.slice(this.rangeFrom, this.rangeTo + 1);
    if (this.limitN !== null) result = result.slice(0, this.limitN);
    result = result.slice(0, POSTGREST_MAX_ROWS);
    call.rows = result.length;

    if (this.head) return { data: null, error: null, count: total };
    const data = result.map((row) => this.project(row));
    return this.finish(data, this.countMode ? total : null);
  }

  private finish(rows: Row[], count: number | null = null) {
    if (this.op !== "select" && !this.returning) return { data: null, error: null, count };
    const data = this.op === "select" ? rows : rows.map((row) => this.project(row));
    if (this.singleMode === "one") {
      return data.length === 1
        ? { data: data[0], error: null, count }
        : { data: null, error: { code: "PGRST116", message: "não encontrou exatamente uma linha" }, count };
    }
    if (this.singleMode === "maybe") return { data: data[0] ?? null, error: null, count };
    return { data, error: null, count };
  }

  then<A = { data: unknown; error: unknown; count: number | null }, B = never>(
    onFulfilled?: ((value: { data: unknown; error: unknown; count: number | null }) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.execute())
      .then(onFulfilled, onRejected);
  }
}

/**
 * Cliente falso com a mesma forma do supabase-js (só o que o GenteSync usa).
 */
export function createFakeClient(db: FakeDb) {
  return {
    from(table: string) {
      const query = new Query(db, table);
      // `.single()` é palavra usada no supabase-js; o método interno tem outro nome para o TypeScript.
      return Object.assign(query, { single: () => query.singleRow() });
    },
    async rpc(name: string, args: Record<string, unknown>) {
      const handler = db.rpc[name];
      if (!handler) throw new Error(`fake-supabase: rpc ${name} não simulada`);
      return { data: handler(args), error: null };
    },
    auth: {
      async getUser() {
        throw new Error("fake-supabase: auth não simulado (use getActiveOrgContext falso)");
      },
    },
  };
}
