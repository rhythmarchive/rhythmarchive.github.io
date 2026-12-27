import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/core.js';

export class Database implements D1Database {
  sqlite = new DatabaseSync(':memory:', { enableDoubleQuotedStringLiterals: true });
  queries: string[] = [];
  failOn = '';
  constructor() {
    const root = new URL('../migrations/', import.meta.url);
    for (const file of readdirSync(root).filter(x => x.endsWith('.sql')).sort()) this.sqlite.exec(readFileSync(new URL(file, root), 'utf8'));
  }
  prepare(sql: string): D1PreparedStatement {
    const self = this;
    const statement = (values: unknown[] = []): D1PreparedStatement => ({
      bind: (...args) => statement(args),
      async run<T>(): Promise<D1Result<T>> {
        self.queries.push(sql); if (self.failOn && sql.includes(self.failOn)) throw new Error('database_failure');
        return {meta: {changes: Number(self.sqlite.prepare(sql).run(...values as SQLInputValue[]).changes)}};
      },
      async all<T>(): Promise<D1Result<T>> {
        self.queries.push(sql); if (self.failOn && sql.includes(self.failOn)) throw new Error('database_failure');
        return {results: self.sqlite.prepare(sql).all(...values as SQLInputValue[]) as T[]};
      },
      async first<T>(): Promise<T | null> {
        self.queries.push(sql); if (self.failOn && sql.includes(self.failOn)) throw new Error('database_failure');
        return self.sqlite.prepare(sql).get(...values as SQLInputValue[]) as T ?? null;
      },
    });
    return statement();
  }
  async batch(statements: D1PreparedStatement[]): Promise<D1Result[]> {
    this.sqlite.exec('BEGIN');
    try { const results = []; for (const statement of statements) results.push(await statement.run()); this.sqlite.exec('COMMIT'); return results; }
    catch (error) { this.sqlite.exec('ROLLBACK'); throw error; }
  }
  row(sql: string): Record<string, unknown> { return this.sqlite.prepare(sql).get()!; }
}
