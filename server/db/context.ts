/**
 * `ctx.db` on Postgres, with the same calls the restaurant functions already use:
 * get / insert / patch / replace / delete and query().withIndex().filter().order().
 */
import { TABLES, fieldSql, isTable, type TableName } from './tables.ts';

export interface Sql {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

type Doc = Record<string, any> & { _id: string; _creationTime: number };

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
function newId(table: TableName): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `${table}_${Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('')}`;
}

/** The table an id belongs to, or null when the string is not one of our ids. */
export function tableOf(id: unknown): TableName | null {
  if (typeof id !== 'string') return null;
  const cut = id.lastIndexOf('_');
  const table = id.slice(0, cut);
  return cut > 0 && isTable(table) ? table : null;
}

const toDoc = (row: { id: string; created_at: number; doc: any }): Doc => ({ ...row.doc, _id: row.id, _creationTime: row.created_at });

/** Drops `_id`, `_creationTime` and undefined fields: an absent field is how "not set" is stored. */
function body(value: Record<string, unknown>): string {
  const { _id, _creationTime, ...rest } = value;
  return JSON.stringify(rest);
}

type Op = '=' | '>' | '>=' | '<' | '<=';
interface Condition {
  field: string;
  op: Op;
  value: unknown;
}

interface RangeBuilder {
  eq(field: string, value: unknown): RangeBuilder;
  gt(field: string, value: unknown): RangeBuilder;
  gte(field: string, value: unknown): RangeBuilder;
  lt(field: string, value: unknown): RangeBuilder;
  lte(field: string, value: unknown): RangeBuilder;
}

class Query {
  private conditions: Condition[] = [];
  private indexFields: readonly string[] = [];
  private direction: 'asc' | 'desc' = 'asc';

  private sql: Sql;
  private table: TableName;

  constructor(sql: Sql, table: TableName) {
    this.sql = sql;
    this.table = table;
  }

  withIndex(name: string, range?: (q: RangeBuilder) => unknown): this {
    const fields = (TABLES[this.table].indexes as Record<string, readonly string[]>)[name];
    if (!fields) throw new Error(`Unknown index ${this.table}.${name}`);
    this.indexFields = fields;
    const add = (op: Op) => (field: string, value: unknown) => {
      if (!fields.includes(field)) throw new Error(`${field} is not in index ${name}`);
      this.conditions.push({ field, op, value });
      return builder;
    };
    const builder: RangeBuilder = { eq: add('='), gt: add('>'), gte: add('>='), lt: add('<'), lte: add('<=') };
    range?.(builder);
    return this;
  }

  /** Only equality on one field is used by the app: q.eq(q.field('x'), value). */
  filter(build: (q: { field(name: string): { field: string }; eq(a: { field: string }, value: unknown): Condition }) => Condition): this {
    this.conditions.push(build({ field: (field) => ({ field }), eq: (a, value) => ({ field: a.field, op: '=', value }) }));
    return this;
  }

  order(direction: 'asc' | 'desc'): this {
    this.direction = direction;
    return this;
  }

  private async run(limit?: number): Promise<Doc[]> {
    const params: unknown[] = [];
    const where = this.conditions.map((c) => {
      if (c.value === undefined) {
        if (c.op !== '=') throw new Error('Only eq() can match a missing field.');
        return `${fieldSql(c.field)} is null`;
      }
      params.push(JSON.stringify(c.value));
      return `${fieldSql(c.field)} ${c.op} $${params.length}::text::jsonb`;
    });
    const dir = this.direction === 'asc' ? 'asc nulls first' : 'desc nulls last';
    const orderBy = [...this.indexFields.map(fieldSql), 'created_at', 'id'].map((e) => `${e} ${dir}`).join(', ');
    let text = `select id, created_at, doc from "${this.table}"`;
    if (where.length) text += ` where ${where.join(' and ')}`;
    text += ` order by ${orderBy}`;
    if (limit !== undefined) text += ` limit ${Math.max(0, Math.floor(limit))}`;
    return (await this.sql.query(text, params)).rows.map(toDoc);
  }

  collect(): Promise<Doc[]> {
    return this.run();
  }
  take(n: number): Promise<Doc[]> {
    return this.run(n);
  }
  async first(): Promise<Doc | null> {
    return (await this.run(1))[0] ?? null;
  }
  async unique(): Promise<Doc | null> {
    const rows = await this.run(2);
    if (rows.length > 1) throw new Error(`unique() found more than one row in ${this.table}`);
    return rows[0] ?? null;
  }
}

export function createDb(sql: Sql) {
  async function get(id: string): Promise<Doc | null> {
    const table = tableOf(id);
    if (!table) return null;
    const { rows } = await sql.query(`select id, created_at, doc from "${table}" where id = $1`, [id]);
    return rows[0] ? toDoc(rows[0]) : null;
  }
  async function write(id: string, value: Record<string, unknown>) {
    await sql.query(`update "${tableOf(id)}" set doc = $2::text::jsonb where id = $1`, [id, body(value)]);
  }
  return {
    get,
    query(table: string) {
      if (!isTable(table)) throw new Error(`Unknown table ${table}`);
      return new Query(sql, table);
    },
    async insert(table: string, value: Record<string, unknown>): Promise<string> {
      if (!isTable(table)) throw new Error(`Unknown table ${table}`);
      const id = newId(table);
      await sql.query(`insert into "${table}" (id, created_at, doc) values ($1, $2, $3::text::jsonb)`, [id, Date.now(), body(value)]);
      return id;
    },
    /** Shallow merge; a field set to undefined is removed. */
    async patch(id: string, changes: Record<string, unknown>): Promise<void> {
      const current = await get(id);
      if (!current) throw new Error(`patch: no document ${id}`);
      await write(id, { ...current, ...changes });
    },
    async replace(id: string, value: Record<string, unknown>): Promise<void> {
      if (!(await get(id))) throw new Error(`replace: no document ${id}`);
      await write(id, value);
    },
    async delete(id: string): Promise<void> {
      const table = tableOf(id);
      if (!table) throw new Error(`delete: bad id ${id}`);
      await sql.query(`delete from "${table}" where id = $1`, [id]);
    },
  };
}

export type Db = ReturnType<typeof createDb>;
