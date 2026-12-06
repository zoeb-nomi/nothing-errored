/** Reads the table list, the row counts and, for small columns, the values that occur. Runs in the worker. */
import type { Database } from 'sql.js';

export type Value = string | number;
export interface ColumnInfo {
  name: string;
  type: string;
  /** The distinct non-null values, sorted, when there are few of them and they are short. */
  values?: Value[];
}
export interface TableInfo {
  name: string;
  rows: number;
  columns: ColumnInfo[];
}

export const MAX_VALUES = 8;
export const MAX_AVG_LENGTH = 24;

const quote = (name: string): string => `"${name.replace(/"/g, '""')}"`;

function valuesOf(d: Database, table: string, column: string): Value[] | undefined {
  const t = quote(table);
  const c = quote(column);
  const head = d.exec(
    `SELECT COUNT(DISTINCT ${c}), AVG(LENGTH(CAST(${c} AS TEXT))) FROM ${t} WHERE ${c} IS NOT NULL`,
  )[0]?.values[0];
  const distinct = Number(head?.[0] ?? 0);
  const avg = Number(head?.[1] ?? 0);
  if (distinct === 0 || distinct > MAX_VALUES || avg > MAX_AVG_LENGTH) return undefined;
  const rows =
    d.exec(`SELECT DISTINCT ${c} FROM ${t} WHERE ${c} IS NOT NULL ORDER BY ${c} LIMIT ${MAX_VALUES}`)[0]
      ?.values ?? [];
  const out = rows.map((r) => r[0]).filter((v): v is Value => typeof v === 'string' || typeof v === 'number');
  return out.length === rows.length ? out : undefined;
}

export function schemaOf(d: Database): TableInfo[] {
  const names = d.exec(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const out: TableInfo[] = [];
  for (const row of names[0]?.values ?? []) {
    const name = String(row[0]);
    const count = Number(d.exec(`SELECT COUNT(*) FROM ${quote(name)}`)[0]?.values[0]?.[0] ?? 0);
    const cols = (d.exec(`PRAGMA table_info(${quote(name)})`)[0]?.values ?? []).map((c) => {
      const column: ColumnInfo = { name: String(c[1]), type: String(c[2] ?? '') };
      const values = valuesOf(d, name, column.name);
      if (values) column.values = values;
      return column;
    });
    out.push({ name, rows: count, columns: cols });
  }
  return out;
}

/** The text to put in the editor for a value: strings quoted with doubled apostrophes, numbers as they are. */
export const sqlLiteral = (v: Value): string =>
  typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`;

/** The label for a value, cut at 24 characters. */
export const shortValue = (v: Value): string => {
  const s = String(v);
  return s.length > 24 ? `${s.slice(0, 23)}...` : s;
};
